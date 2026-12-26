// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/serve.js
//
// One static server for every books browser spec, serving production's own
// security headers so a bundle that only passes under a permissive test
// server can't reach CI. The header values come from
// infra/main/resources/security-headers.json, the same file
// SpreadsheetsStack.java reads when it builds the CloudFront response
// headers policy -- one source, read at synth time and at test time.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SECURITY_HEADERS_PATH = path.join(__dirname, "../../infra/main/resources/security-headers.json");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".toml": "text/plain; charset=utf-8",
  ".jsonl": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};

function readSecurityHeaders(headersPath) {
  const config = JSON.parse(fs.readFileSync(headersPath, "utf-8"));
  const headers = {
    "Content-Security-Policy": config.contentSecurityPolicy,
    "Strict-Transport-Security": `max-age=${config.strictTransportSecurityMaxAgeSeconds}${config.strictTransportSecurityIncludeSubdomains ? "; includeSubDomains" : ""}`,
    "X-Frame-Options": config.frameOption,
    "Referrer-Policy": config.referrerPolicy,
    ...config.customHeaders,
  };
  if (config.contentTypeOptionsNosniff) headers["X-Content-Type-Options"] = "nosniff";
  if (config.xssProtection) headers["X-XSS-Protection"] = `1${config.xssProtectionModeBlock ? "; mode=block" : ""}`;
  return headers;
}

// Starts a static file server over rootDir with production's security
// headers set on every response, read from headersPath (default: the
// spreadsheets site's own). Returns { baseUrl, close } -- close tears the
// server down and resolves once it's fully stopped. headersFor gives a file's
// further headers from its path under rootDir.
export function startStaticServer(rootDir, headersPath = SECURITY_HEADERS_PATH, headersFor = () => ({})) {
  return startServer((requested) => ({ root: rootDir, requested }), headersPath, headersFor);
}

const DIYA_GL_DIR = path.join(__dirname, "../diya-gl.co.uk/public");
const SUBMIT_SITE_DIR = path.join(__dirname, "submit-site");
const ACCOUNTING_PREFIX = "/accounting/";

// The DIYA-GL pages as DIY Accounting Submit serves them: /accounting/ with the prefix removed is
// the DIYA-GL site, everything else is Submit, whose own scripts, style sheet and book store
// submitDir holds as small copies, and every response carries Submit's security headers. The
// account answers with no books; a test that needs some answers /api/v1 itself through
// page.route. siteDir is the DIYA-GL site to serve, and headersFor gives a file's further headers.
// Adds accountingUrl, the address the DIYA-GL pages are under.
export async function startEmbeddedServer(submitDir = SUBMIT_SITE_DIR, siteDir = DIYA_GL_DIR, headersFor = () => ({})) {
  const server = await startServer(
    (requested) =>
      requested.startsWith(ACCOUNTING_PREFIX)
        ? { root: siteDir, requested: requested.slice(ACCOUNTING_PREFIX.length - 1) }
        : { root: submitDir, requested: requested === "/api/v1/books" ? "/account-books.json" : requested },
    path.join(SUBMIT_SITE_DIR, "security-headers.json"),
    headersFor,
  );
  return { ...server, accountingUrl: server.baseUrl + ACCOUNTING_PREFIX.slice(0, -1) };
}

function startServer(locate, headersPath, headersFor) {
  const securityHeaders = readSecurityHeaders(headersPath);
  const server = http.createServer((req, res) => {
    const { root: rootDir, requested } = locate(decodeURIComponent(new URL(req.url, "http://localhost").pathname));
    const filePath = path.join(rootDir, requested);
    for (const [name, value] of Object.entries(securityHeaders)) {
      res.setHeader(name, value);
    }
    if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream", ...headersFor(requested) });
    res.end(fs.readFileSync(filePath));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve({
        baseUrl,
        close: () =>
          new Promise((resolveClose) => {
            server.close(resolveClose);
            // server.close() waits for every open connection; a browser's kept-alive
            // connection would hold the test open until Playwright's timeout.
            server.closeAllConnections();
          }),
      });
    });
  });
}
