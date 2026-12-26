// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/filing-view-links.js
//
// The two links to the filing view that an assistant's chat gives, for a browser test: one names a
// saved book's sealed address, and one carries the whole book.

import path from "node:path";
import zlib from "node:zlib";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";
import { writeBookJson } from "../../app/lib/diya-gl-engine.js";

export const BOOK_ID = "3f8e6d52-7a41-4c0b-9d15-6b2f8e0a7c94";
const EXAMPLES = { ltd: "examples/brickwork-pro/ltd-vat", se: "examples/brickwork-pro/se-vat" };

/** An example's records as a person's own book: { book, lines }, changed by change when given. */
export function ownBook(product, change = (one) => one) {
  return change(loadDiyaGlData(path.join(process.cwd(), EXAMPLES[product])));
}

/** The book as the DIYA-GL JSON download writes it. */
export function bookDocument({ book, lines }) {
  return JSON.parse(writeBookJson(book, lines));
}

export function deflated(value) {
  return zlib.deflateRawSync(Buffer.from(JSON.stringify(value), "utf8")).toString("base64url");
}

/** The nine boxes of BrickWork Pro's quarter to 30 June 2025, as a chat shows them. */
export const BOXES = [5610, 0, 5610, 3789, 1821, 28050, 18945, 0, 0];

/** Boxes 1 to 9 as the link carries them. */
export const inLink = (boxes) => boxes.map((figure) => figure.toFixed(2)).join(",");

/** The view and its period: the quarter to a day, or the days from one to the other. */
const viewOf = (from, to) => `view=file-vat${from ? `&from=${from}` : ""}&to=${to}`;

/** The link of a book that is in the chat alone. */
export function chatLink(base, product, own, { from, to = "2025-06-30", boxes = BOXES, bookId = BOOK_ID } = {}) {
  const data = deflated({ bookId, product, book: bookDocument(own) });
  return `${base}/${product}.html?${viewOf(from, to)}&utm_source=claude&utm_medium=mcp#boxes=${inLink(boxes)}&book=${data}`;
}

/** The link of a book that is saved in an account, by its sealed address: a practice's client's with clientId. */
export function savedLink(base, product, address, { from, to = "2025-06-30", boxes = BOXES, bookId = BOOK_ID, clientId } = {}) {
  const query = `${viewOf(from, to)}&utm_source=claude&utm_medium=mcp&book=${encodeURIComponent(address)}`;
  return `${base}/${product}.html?${query}#bookId=${bookId}${clientId ? `&clientId=${clientId}` : ""}&boxes=${inLink(boxes)}`;
}
