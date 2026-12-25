// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// workbook-sample-marker.js — a sample book's diya-gl:sample marker carried
// through a written workbook. No sheet has a cell for it, so it rides in the
// workbook's custom document properties (docProps/custom.xml), which Excel and
// LibreOffice keep when they save the file. A workbook read back into a book
// gets the marker again, so a sample book saved as a workbook and opened
// again is still a sample book and still files nothing.

import { customPropertyOf, withCustomProperty } from "./workbook-custom-properties.js";

export const SAMPLE_PROPERTY = "diya-gl:sample";

/**
 * The workbook with the sample marker in its custom document properties.
 * @param {Uint8Array} bytes - an .xlsx
 * @param {{scenario: string, asOf: string}} marker - the book's diya-gl:sample table
 * @returns {Promise<Uint8Array>}
 */
export async function withSampleMarker(bytes, marker) {
  return withCustomProperty(bytes, SAMPLE_PROPERTY, JSON.stringify({ scenario: marker.scenario, asOf: marker.asOf }));
}

/**
 * The sample marker a workbook carries, or null when it carries none.
 * @param {JSZip} zip - the opened workbook
 * @returns {Promise<{scenario: string, asOf: string}|null>}
 */
export async function sampleMarkerOf(zip) {
  const text = await customPropertyOf(zip, SAMPLE_PROPERTY);
  if (text === null) return null;
  const marker = JSON.parse(text);
  if (typeof marker?.scenario !== "string" || typeof marker?.asOf !== "string") {
    throw new Error(`The workbook's ${SAMPLE_PROPERTY} property names no scenario and day`);
  }
  return { scenario: marker.scenario, asOf: marker.asOf };
}
