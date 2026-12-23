// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// example-workbooks.js — the cheese shop ladder's steps as filled workbooks:
// for each step a zip with its workbooks, its story and expected figures as
// README.txt, and the licence. The books carry no sample marker, so each
// workbook gets one here and Submit files nothing live from it.

import JSZip from "jszip";
import { saveWorkbookFiles } from "./product-workbook.js";
import { withSampleMarker } from "./workbook-sample-marker.js";

const ZIP_ENTRY_DATE = new Date(Date.UTC(1980, 0, 1));
const EXPECTED = "## Expected figures";

export const exampleZipName = (key) => `${key}.zip`;

const plain = (text) => text.replace(/\*\*/g, "").replace(/`/g, "");

// A markdown table as columns of text, each as wide as its widest cell.
function textTable(rows) {
  const cells = rows
    .filter((row) => !/^\|[\s:|-]+\|$/.test(row))
    .map((row) =>
      row
        .slice(1, -1)
        .split("|")
        .map((cell) => plain(cell.trim())),
    );
  const widths = cells[0].map((_, column) => Math.max(...cells.map((row) => row[column].length)));
  const figures = cells[0].map((_, column) => cells.slice(1).every((row) => /^-?[\d,.]+$/.test(row[column])));
  return cells.map((row) =>
    row
      .map((cell, column) => (figures[column] ? cell.padStart(widths[column]) : cell.padEnd(widths[column])))
      .join("  ")
      .trimEnd(),
  );
}

// The step's README says how to file its returns; a marked sample files none.
const isAboutFiling = (line) => line.startsWith("Each return is filed through Submit");

/**
 * A step's README.md as the plain text of its zip: the story and every section
 * to the end of the expected figures. What follows them there is for a reader
 * of the source repository.
 * @param {string} markdown
 * @returns {string}
 */
export function exampleReadme(markdown) {
  const at = markdown.indexOf(EXPECTED);
  if (at < 0) throw new Error(`The step's README has no "${EXPECTED}" section`);
  const figures = markdown.slice(at).match(/^## Expected figures\n+(?:\|.*\|\n?)+/);
  if (!figures) throw new Error(`The step's README has no table under "${EXPECTED}"`);
  const lines = (markdown.slice(0, at) + figures[0]).split("\n").filter((line) => !line.startsWith("<!--") && !isAboutFiling(line));
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const heading = lines[i].match(/^#+ (.*)$/);
    if (heading) {
      out.push(plain(heading[1]), "-".repeat(plain(heading[1]).length));
    } else if (lines[i].startsWith("|")) {
      const table = [];
      while (lines[i]?.startsWith("|")) table.push(lines[i++]);
      out.push(...textTable(table));
      i--;
    } else out.push(plain(lines[i]));
  }
  const note =
    "This is a worked example. Every workbook in it is marked as a sample, so DIY Accounting Submit files nothing live from it.\nFor your own records, download a blank package: https://spreadsheets.diyaccounting.co.uk/download.html";
  return `${out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()}\n\n${note}\n`;
}

/**
 * One step's zip: a folder with the marked workbooks, README.txt and LICENCE.txt.
 * @param {{key: string, book: object, lines: object[], readme: string, licence: string}} step -
 *   key is the step's DIYA-GL example key, readme its README.md
 * @returns {Promise<Uint8Array>}
 */
export async function exampleZip({ key, book, lines, readme, licence }) {
  const marker = { scenario: key, asOf: new Date(book.documentInfo.periodCoveredEnd).toISOString().slice(0, 10) };
  const { files } = await saveWorkbookFiles(book, lines);
  const zip = new JSZip();
  const add = (name, content) => zip.file(`${key}/${name}`, content, { date: ZIP_ENTRY_DATE, createFolders: false });
  add("README.txt", exampleReadme(readme));
  add("LICENCE.txt", licence);
  for (const { name, bytes } of files) add(name, name.endsWith(".xlsx") ? await withSampleMarker(bytes, marker) : bytes);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
