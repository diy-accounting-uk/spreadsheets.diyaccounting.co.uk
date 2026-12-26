// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// sw.js -- the DIYA-GL pages' service worker, scoped to the folder it is served
// from: the whole of diya-gl.co.uk, or /accounting/ on DIY Accounting Submit.
//
// Precaches the shell scripts and stylesheets, the engine bundle, the two
// published schemas, and the tax year, form-layout and example-book data
// every page's example buttons need, so the four DIYA-GL pages -- and one
// example book on each -- keep working with no network at all. The exact
// list and the cache name both come from build-stamp.js
// (scripts/build-diya-gl-bundle.mjs writes it, so this file never needs
// editing when a page's own scripts or examples change): the cache name is
// a hash of every precached file's own bytes, so a rebuild that changed
// nothing keeps the same cache, and one that changed a single file gets a
// new one and drops the old.
//
// Everything else -- an upload, a save, or a new book started from a
// template -- still needs the network; this worker never claims otherwise.
//
// Under /accounting/ the pages also load a few of Submit's own files. Those
// come from the network first, so a Submit deploy shows on the next load, and
// from the cache when there is no network. /accounting/ itself is Submit's
// page. The worker answers for neither it nor any other address of Submit.

importScripts("./build-stamp.js");

const CACHE_PREFIX = "diya-gl-";
const CACHE_NAME = CACHE_PREFIX + self.DIYA_GL_BUILD_STAMP;
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const STAMP_PATH = SCOPE_PATH + "build-stamp.js";
const EMBEDDED = SCOPE_PATH !== "/";
const SUBMIT_PAGES = EMBEDDED ? [SCOPE_PATH, SCOPE_PATH + "index.html"] : [];
const SUBMIT_FILES = EMBEDDED ? self.DIYA_GL_SUBMIT_FILES : [];
const SITE_URLS = [...self.DIYA_GL_PRECACHE_URLS, ...(EMBEDDED ? self.DIYA_GL_EMBEDDED_URLS : [])];
const PRECACHE_URLS = SITE_URLS.map((url) => SCOPE_PATH + url).filter((url) => !SUBMIT_PAGES.includes(url));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          [...PRECACHE_URLS, ...SUBMIT_FILES].map((entry) =>
            cache.add(fromTheSite(entry)).catch((error) => {
              // One missing entry -- built against a checkout that has since
              // moved on -- fails that file only. Everything else still
              // caches, and a page that never asks for the missing one is
              // none the worse for it.
              console.warn(`sw.js: could not precache ${entry}: ${error}`);
            }),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

// The site states no age for its files, so the browser's own cache can answer
// for a file of the last release. "no-cache" makes it ask the site.
function fromTheSite(request) {
  return new Request(request, { cache: "no-cache" });
}

// Network-first for a page navigation, so a freshly deployed page shows up
// the moment it's reachable, falling back to the cached page when it is
// not. Cache-first for everything else in scope -- the engine, the tax and
// form data, an example book -- with a network fetch on a miss, cached for
// next time, so a resource this build did not foresee still works online
// and is available offline from then on.
//
// A page and its scripts have to be of one release. A navigation that finds a
// newer release on the site drops this worker's cache before the page is
// given out, so the page's scripts and engine come from the network too. The
// "?released-files" that pwa.js registers this worker with tells the page so
// (released-files.js).
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (SUBMIT_FILES.includes(url.pathname)) {
    event.respondWith(networkFirst(request, url.pathname));
    return;
  }
  if (!url.pathname.startsWith(SCOPE_PATH) || SUBMIT_PAGES.includes(url.pathname)) return;

  if (request.mode === "navigate") {
    // An embedded page's address names its book (?open=<bookId>) and the file is the same for
    // every book, so one copy serves them all.
    event.respondWith(openPage(request, EMBEDDED ? url.pathname : request));
    return;
  }
  event.respondWith(cacheFirst(request));
});

async function openPage(request, cacheKey) {
  if (await isBehindTheSite()) await caches.delete(CACHE_NAME);
  return networkFirst(request, cacheKey);
}

// Whether the site has another release than this worker's. With no answer from the site, it is not.
async function isBehindTheSite() {
  try {
    const response = await fetch(STAMP_PATH, { cache: "no-store" });
    const stamp = response.ok && /DIYA_GL_BUILD_STAMP = "([^"]+)"/.exec(await response.text());
    return Boolean(stamp) && stamp[1] !== self.DIYA_GL_BUILD_STAMP;
  } catch {
    return false;
  }
}

async function networkFirst(request, cacheKey) {
  try {
    const response = await fetch(fromTheSite(request));
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(cacheKey, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(cacheKey);
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(fromTheSite(request));
  if (response && response.ok) {
    const cache = await caches.open(CACHE_NAME);
    cache.put(request, response.clone());
  }
  return response;
}
