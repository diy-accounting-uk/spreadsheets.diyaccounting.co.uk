#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// serve-templates.mjs — serve this checkout's app/templates on 127.0.0.1, as
// the site serves them, and print the address to give the packed engine as
// DIYA_GL_TEMPLATE_SOURCE. It runs until it is stopped.
//
// Usage: node diya-gl/scripts/serve-templates.mjs

import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "app");
const TEMPLATES_DIR = resolve(APP_DIR, "templates");

const server = createServer((request, response) => {
  const file = resolve(APP_DIR, `.${decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname)}`);
  if (!file.startsWith(TEMPLATES_DIR + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
    response.writeHead(404).end();
    return;
  }
  createReadStream(file).pipe(response);
});
server.listen(0, "127.0.0.1", () => console.log(`http://127.0.0.1:${server.address().port}/`));
