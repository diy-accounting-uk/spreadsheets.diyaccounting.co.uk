// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The note shown just above a download of a package whose workbooks link to each other (Company
// and Self Employed): unzip every file into one folder and open them all, so Excel refreshes the
// links. Single-workbook packages get no note.

var LINKED_PACKAGE_PRODUCTS = ["Company", "SelfEmployed"];

var LINKED_PACKAGE_ARTICLE = "articles/linked-workbooks-show-blank-or-wrong-figures.html";

var LINKED_PACKAGE_IMAGE = "images/workbook-links-panel.png";

function isLinkedPackage(productId) {
  return LINKED_PACKAGE_PRODUCTS.indexOf(productId) !== -1;
}

function linkedPackageNote() {
  var note = document.createElement("div");
  note.className = "linked-note";
  note.setAttribute("data-linked-note", "");
  var image = document.createElement("img");
  image.src = LINKED_PACKAGE_IMAGE;
  image.alt = "Excel's Workbook Links panel: The linked workbook is open and will refresh automatically.";
  image.width = 142;
  image.height = 209;
  var text = document.createElement("p");
  text.textContent =
    "This package is several workbooks that read figures from each other. Unzip the whole package into one folder and open every workbook. " +
    "If Excel shows Unable to refresh, choose Refresh all.";
  var more = document.createElement("p");
  var link = document.createElement("a");
  link.href = LINKED_PACKAGE_ARTICLE;
  link.textContent = "Why the workbooks need each other open";
  more.appendChild(link);
  note.append(image, text, more);
  return note;
}

// Puts the note in a container for a linked package, and empties the container otherwise.
function showLinkedPackageNote(container, productId) {
  if (!container) return;
  container.replaceChildren();
  container.classList.toggle("hidden", !isLinkedPackage(productId));
  if (isLinkedPackage(productId)) container.appendChild(linkedPackageNote());
}
