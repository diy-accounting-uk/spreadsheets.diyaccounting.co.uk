// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

/**
 * docs-download.js — Populates the Documentation Downloads form on download.html
 * from docs/manifest.json, the list of every file in docs/ that
 * app/bin/build-manuals.js writes: each document's title, its web page when it has
 * one, and its files by format.
 */
(function () {
  "use strict";

  var titleSelect = document.getElementById("doc-title-select");
  var formatSelect = document.getElementById("doc-format-select");
  var downloadBtn = document.getElementById("doc-download-btn");

  if (!titleSelect || !formatSelect || !downloadBtn) {
    return;
  }

  var docs = [];

  /* Populate the title dropdown */
  function populate(documents) {
    docs = documents;
    titleSelect.innerHTML = "";
    var placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select a document\u2026";
    titleSelect.appendChild(placeholder);

    docs.forEach(function (doc, index) {
      var opt = document.createElement("option");
      opt.value = index;
      opt.textContent = doc.title;
      titleSelect.appendChild(opt);
    });
  }

  /* When the title changes, populate formats */
  titleSelect.addEventListener("change", function () {
    var idx = titleSelect.value;
    formatSelect.innerHTML = "";

    if (idx === "") {
      var empty = document.createElement("option");
      empty.value = "";
      empty.textContent = "Select a document first";
      formatSelect.appendChild(empty);
      downloadBtn.removeAttribute("href");
      downloadBtn.classList.add("disabled");
      return;
    }

    var selected = docs[parseInt(idx, 10)];
    selected.files.forEach(function (file, fi) {
      var opt = document.createElement("option");
      opt.value = fi;
      opt.textContent = file.format;
      formatSelect.appendChild(opt);
    });

    updateDownloadLink();
  });

  /* When the format changes, update the download link */
  formatSelect.addEventListener("change", updateDownloadLink);

  function updateDownloadLink() {
    var titleIdx = titleSelect.value;
    var formatIdx = formatSelect.value;

    if (titleIdx === "" || formatIdx === "") {
      downloadBtn.removeAttribute("href");
      downloadBtn.textContent = "Download Document";
      downloadBtn.classList.add("disabled");
      return;
    }

    var file = docs[parseInt(titleIdx, 10)].files[parseInt(formatIdx, 10)];
    downloadBtn.href = file.page || "docs/" + encodeURIComponent(file.filename);
    downloadBtn.toggleAttribute("download", !file.page);
    downloadBtn.textContent = file.page ? "Open the web page" : "Download Document";
    downloadBtn.classList.remove("disabled");
  }

  /* Initial state */
  var initOpt = document.createElement("option");
  initOpt.value = "";
  initOpt.textContent = "Select a document first";
  formatSelect.appendChild(initOpt);
  downloadBtn.classList.add("disabled");

  fetch("docs/manifest.json")
    .then(function (response) {
      if (!response.ok) throw new Error("docs/manifest.json answered " + response.status);
      return response.json();
    })
    .then(function (manifest) {
      populate(manifest.documents);
    })
    .catch(function () {
      titleSelect.innerHTML = "";
      var failed = document.createElement("option");
      failed.value = "";
      failed.textContent = "The document list did not load";
      titleSelect.appendChild(failed);
    });
})();
