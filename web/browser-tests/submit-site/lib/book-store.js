// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// A small copy of DIY Accounting Submit's /lib/book-store.js for the browser tests: the books a
// filing form or a receipt keeps in this browser, { bookId, product, book, receivedAt, source },
// where book is the document the DIYA-GL JSON download writes.

import { inflatedJson } from "./diya-gl-link.js";

const DATABASE = "diya-gl-books";
const STORE = "books";

let opened;
function database() {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "bookId" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opened;
}

async function inStore(mode, act) {
  const transaction = (await database()).transaction(STORE, mode);
  const request = act(transaction.objectStore(STORE));
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
  });
}

export function saveBook({ bookId, product, book, source }) {
  return inStore("readwrite", (store) => store.put({ bookId, product, book, receivedAt: new Date().toISOString(), source }));
}

export async function validBookFields({ bookId, product, bookDeflated }) {
  return { bookId, product, book: await inflatedJson(bookDeflated) };
}

export function readBook(bookId) {
  return inStore("readonly", (store) => store.get(bookId));
}

export function listBooks() {
  return inStore("readonly", (store) => store.getAll());
}
