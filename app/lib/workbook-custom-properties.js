// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-custom-properties.js — what a book says that no sheet has a cell
// for, carried in a written workbook's custom document properties
// (docProps/custom.xml), which Excel and LibreOffice keep when they save the
// file.

import JSZip from "jszip";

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

const patternOf = (name) => new RegExp(`<property\\b[^>]*\\bname="${name}"[^>]*>([\\s\\S]*?)</property>`);

/**
 * The workbook with a text in its custom document properties, in place of any
 * earlier text of the same name.
 * @param {Uint8Array} bytes - an .xlsx
 * @param {string} name - the property's name
 * @param {string} text
 * @returns {Promise<Uint8Array>}
 */
export async function withCustomProperty(bytes, name, text) {
  const zip = await JSZip.loadAsync(bytes);
  const existing = zip.file(CUSTOM_PART);
  let xml = existing ? await existing.async("string") : CUSTOM_SKELETON;
  xml = xml.replace(patternOf(name), "");
  const pids = [...xml.matchAll(/\bpid="(\d+)"/g)].map((match) => parseInt(match[1], 10));
  const pid = pids.length ? Math.max(...pids) + 1 : 2;
  const property = `<property fmtid="${CUSTOM_FMTID}" pid="${pid}" name="${name}"><vt:lpwstr>${escapeXml(text)}</vt:lpwstr></property>`;
  xml = xml.includes("</Properties>")
    ? xml.replace("</Properties>", `${property}</Properties>`)
    : xml.replace(/<Properties\b([^>]*)\/>/, `<Properties$1>${property}</Properties>`);
  zip.file(CUSTOM_PART, xml, { date: existing ? existing.date : DOS_EPOCH, createFolders: false });
  if (!existing) await declareCustomPart(zip);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

/**
 * The text a workbook's custom document properties hold under a name.
 * @param {JSZip} zip - the opened workbook
 * @param {string} name - the property's name
 * @returns {Promise<string|null>} null when it holds none
 */
export async function customPropertyOf(zip, name) {
  const part = zip.file(CUSTOM_PART);
  const match = part && (await part.async("string")).match(patternOf(name));
  if (!match) return null;
  const text = match[1].match(/<vt:lpwstr>([\s\S]*?)<\/vt:lpwstr>/);
  if (!text) throw new Error(`The workbook's ${name} property holds no text`);
  return unescapeXml(text[1]);
}
