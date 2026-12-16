// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-sample-marker.js — a sample book's diya-gl:sample marker carried
// through a written workbook. No sheet has a cell for it, so it rides in the
// workbook's custom document properties (docProps/custom.xml), which Excel and
// LibreOffice keep when they save the file. A workbook read back into a book
// gets the marker again, so a sample book saved as a workbook and opened
// again is still a sample book and still files nothing.

import JSZip from "jszip";

export const SAMPLE_PROPERTY = "diya-gl:sample";

const CUSTOM_PART = "docProps/custom.xml";
const CUSTOM_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.custom-properties+xml";
const CUSTOM_RELATIONSHIP = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties";
// The format id every custom property carries (ECMA-376 Part 1, 22.3.2.2).
const CUSTOM_FMTID = "{D5CDD505-2E9C-101B-9397-08002B2CF9AE}";
const CUSTOM_SKELETON =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
  '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties"' +
  ' xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"></Properties>';
const DOS_EPOCH = new Date(Date.UTC(1980, 0, 1));

const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unescapeXml = (text) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");

const PROPERTY_PATTERN = new RegExp(`<property\\b[^>]*\\bname="${SAMPLE_PROPERTY}"[^>]*>([\\s\\S]*?)</property>`);

async function declareCustomPart(zip) {
  const typesFile = zip.file("[Content_Types].xml");
  if (!typesFile) throw new Error("The workbook has no [Content_Types].xml to declare its custom properties in");
  const types = await typesFile.async("string");
  if (!types.includes(`PartName="/${CUSTOM_PART}"`)) {
    const override = `<Override PartName="/${CUSTOM_PART}" ContentType="${CUSTOM_CONTENT_TYPE}"/>`;
    zip.file("[Content_Types].xml", types.replace("</Types>", `${override}</Types>`), { date: typesFile.date, createFolders: false });
  }
  const relsFile = zip.file("_rels/.rels");
  if (!relsFile) throw new Error("The workbook has no _rels/.rels to relate its custom properties from");
  const rels = await relsFile.async("string");
  if (rels.includes(`Type="${CUSTOM_RELATIONSHIP}"`)) return;
  const taken = [...rels.matchAll(/Id="rId(\d+)"/g)].map((match) => parseInt(match[1], 10));
  const id = `rId${taken.length ? Math.max(...taken) + 1 : 1}`;
  const relationship = `<Relationship Id="${id}" Type="${CUSTOM_RELATIONSHIP}" Target="${CUSTOM_PART}"/>`;
  zip.file("_rels/.rels", rels.replace("</Relationships>", `${relationship}</Relationships>`), {
    date: relsFile.date,
    createFolders: false,
  });
}

/**
 * The workbook with the sample marker in its custom document properties.
 * @param {Uint8Array} bytes - an .xlsx
 * @param {{scenario: string, asOf: string}} marker - the book's diya-gl:sample table
 * @returns {Promise<Uint8Array>}
 */
export async function withSampleMarker(bytes, marker) {
  const zip = await JSZip.loadAsync(bytes);
  const existing = zip.file(CUSTOM_PART);
  let xml = existing ? await existing.async("string") : CUSTOM_SKELETON;
  xml = xml.replace(PROPERTY_PATTERN, "");
  const pids = [...xml.matchAll(/\bpid="(\d+)"/g)].map((match) => parseInt(match[1], 10));
  const pid = pids.length ? Math.max(...pids) + 1 : 2;
  const value = escapeXml(JSON.stringify({ scenario: marker.scenario, asOf: marker.asOf }));
  const property = `<property fmtid="${CUSTOM_FMTID}" pid="${pid}" name="${SAMPLE_PROPERTY}"><vt:lpwstr>${value}</vt:lpwstr></property>`;
  xml = xml.includes("</Properties>")
    ? xml.replace("</Properties>", `${property}</Properties>`)
    : xml.replace(/<Properties\b([^>]*)\/>/, `<Properties$1>${property}</Properties>`);
  zip.file(CUSTOM_PART, xml, { date: existing ? existing.date : DOS_EPOCH, createFolders: false });
  if (!existing) await declareCustomPart(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

/**
 * The sample marker a workbook carries, or null when it carries none.
 * @param {JSZip} zip - the opened workbook
 * @returns {Promise<{scenario: string, asOf: string}|null>}
 */
export async function sampleMarkerOf(zip) {
  const part = zip.file(CUSTOM_PART);
  if (!part) return null;
  const match = (await part.async("string")).match(PROPERTY_PATTERN);
  if (!match) return null;
  const text = match[1].match(/<vt:lpwstr>([\s\S]*?)<\/vt:lpwstr>/);
  if (!text) throw new Error(`The workbook's ${SAMPLE_PROPERTY} property holds no text`);
  const marker = JSON.parse(unescapeXml(text[1]));
  if (typeof marker?.scenario !== "string" || typeof marker?.asOf !== "string") {
    throw new Error(`The workbook's ${SAMPLE_PROPERTY} property names no scenario and day`);
  }
  return { scenario: marker.scenario, asOf: marker.asOf };
}
