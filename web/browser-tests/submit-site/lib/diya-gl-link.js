// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// A small copy of DIY Accounting Submit's /lib/diya-gl-link.js for the browser tests: the reader of a
// book compressed with deflate-raw as base64url.

import { DIYA_GL_SITE } from "./diya-gl-site.js";

export { DIYA_GL_SITE };

export async function inflatedJson(text) {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const inflated = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(inflated).text());
}
