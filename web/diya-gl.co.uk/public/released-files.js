// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/diya-gl.co.uk/public/released-files.js
//
// A browser that has been here before can hold a service worker that takes the page from the
// network and the page's scripts, styles and engine from its own saved copy, which is one release
// behind on the first visit after a release. This script, the first of every page, finds such a
// worker, drops its saved copy, brings the released files in and loads the same address again.
//
// It stops the page before any other script runs, because one of them reads the book in the
// address (#book=) and takes it out. The second load has the address as it was.
//
// It does nothing on a page that no worker answers for, with no network, and under a worker that
// keeps to the released files itself, whose address pwa.js marks with "?released-files".

(function () {
  "use strict";

  var CACHE_PREFIX = "diya-gl-";
  var STAMP_FILE = "build-stamp.js";

  var worker = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!worker || /\?released-files$/.test(worker.scriptURL)) return;

  // The released build-stamp.js, or null. The query is new each time, so neither the worker nor
  // the browser's own cache holds a copy to answer with. The request is synchronous because no
  // later script may start before the answer.
  function readReleased() {
    var request = new XMLHttpRequest();
    request.open("GET", STAMP_FILE + "?live=" + Date.now(), false);
    try {
      request.send();
    } catch (e) {
      return null; // no network: the page opens from the saved copy
    }
    if (request.status !== 200) return null;
    var stamp = /DIYA_GL_BUILD_STAMP = "([^"]+)"/.exec(request.responseText);
    var files = /DIYA_GL_PRECACHE_URLS = (\[[^\]]*\])/.exec(request.responseText);
    var embedded = /DIYA_GL_EMBEDDED_URLS = (\[[^\]]*\])/.exec(request.responseText);
    if (!stamp || !files || !embedded) return null;
    return { stamp: stamp[1], files: JSON.parse(files[1]).concat(JSON.parse(embedded[1])) };
  }

  // Marks the release in this tab, true the first time. The worker writes its cache again under
  // its old name, so without the mark every load would find an old cache and load once more.
  function isFirstLoadOf(stamp) {
    var key = "diya-gl-released-files";
    try {
      if (window.sessionStorage.getItem(key) === stamp) return false;
      window.sessionStorage.setItem(key, stamp);
      return true;
    } catch (e) {
      return false; // no storage, no mark: loading again could go on for ever
    }
  }

  function dropOldCaches(stamp) {
    return caches.keys().then(function (names) {
      return Promise.all(
        names
          .filter(function (name) {
            return name.indexOf(CACHE_PREFIX) === 0 && name !== CACHE_PREFIX + stamp;
          })
          .map(function (name) {
            return caches.delete(name);
          }),
      );
    });
  }

  // The site states no age for its files, so the browser's own cache can answer for a file of the
  // last release. "no-cache" makes it ask the site.
  function bringIn(files) {
    return Promise.all(
      files.map(function (file) {
        return fetch(file, { cache: "no-cache" }).catch(function (error) {
          console.warn("released-files.js: " + file + " did not load: " + error);
        });
      }),
    );
  }

  var released = readReleased();
  if (!released || !isFirstLoadOf(released.stamp)) return;

  window.stop();
  dropOldCaches(released.stamp)
    .then(function () {
      return bringIn(released.files);
    })
    .catch(function (error) {
      console.warn("released-files.js: the saved copy stays: " + error);
    })
    .then(function () {
      window.location.reload();
    });
})();
