// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-schema-gl-names.test.js — every XBRL GL element a diya-gl schema
// description names (gl-cor:account, gl-bus:paymentMethod, ...) is an
// element of that module of the XBRL GL 2015 Recommendation. A field with no
// GL element says diya-gl: instead.

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GL = JSON.parse(readFileSync(resolve(ROOT, "app", "test", "fixtures", "xbrl-gl-2015-elements.json"), "utf8"));
const SCHEMA_DIRECTORIES = ["web/spreadsheets.diyaccounting.co.uk/public/schema", "web/diya-gl.co.uk/public/schema"];
const SCHEMAS = [
  "diya-gl-book-v2.schema.json",
  "diya-gl-lines-v2.schema.json",
  "diya-gl-book-v3.schema.json",
  "diya-gl-lines-v3.schema.json",
  "diya-gl-book-v4.schema.json",
  "diya-gl-lines-v4.schema.json",
];

const GL_NAME = /(?<![\w-])(gl-[a-z]+):([A-Za-z][A-Za-z0-9]*)/g;
const BARE_GL_MODULE = /(?<![\w-])gl-[a-z]+(?=\s+[\u2014\u2013-]\s)/g;

function descriptions(node, path = "", found = []) {
  if (Array.isArray(node)) node.forEach((child, index) => descriptions(child, `${path}/${index}`, found));
  else if (node && typeof node === "object") {
    for (const [key, child] of Object.entries(node)) {
      if (key === "description" && typeof child === "string") found.push({ path, text: child });
      else descriptions(child, `${path}/${key}`, found);
    }
  }
  return found;
}

function glNamesNotInTheRecommendation(schema) {
  const unknown = [];
  for (const { path, text } of descriptions(schema)) {
    for (const [, module, element] of text.matchAll(GL_NAME)) {
      if (!GL.modules[module]?.includes(element)) unknown.push(`${path}: ${module}:${element}`);
    }
    for (const [bare] of text.matchAll(BARE_GL_MODULE)) unknown.push(`${path}: ${bare} names no element`);
  }
  return unknown;
}

function glNamesIn(schema) {
  return descriptions(schema).flatMap(({ text }) => [...text.matchAll(GL_NAME)].map(([name]) => name));
}

describe.each(SCHEMA_DIRECTORIES.flatMap((directory) => SCHEMAS.map((file) => `${directory}/${file}`)))("%s", (schemaPath) => {
  const schema = JSON.parse(readFileSync(resolve(ROOT, schemaPath), "utf8"));

  it("names only XBRL GL 2015 elements in its descriptions", () => {
    expect(glNamesIn(schema).length).toBeGreaterThan(20);
    expect(glNamesNotInTheRecommendation(schema)).toEqual([]);
  });
});

describe("the GL name check", () => {
  const schema = JSON.parse(readFileSync(resolve(ROOT, SCHEMA_DIRECTORIES[0], "diya-gl-book-v4.schema.json"), "utf8"));

  it("names exactly the description whose element is in the wrong module", () => {
    const broken = structuredClone(schema);
    broken.properties.documentInfo.properties.defaultCurrency.description = "gl-cor:defaultCurrency — ISO 4217 currency code";
    expect(glNamesNotInTheRecommendation(broken)).toEqual(["/properties/documentInfo/properties/defaultCurrency: gl-cor:defaultCurrency"]);
  });

  it("names exactly the description that gives a module and no element", () => {
    const broken = structuredClone(schema);
    broken.properties.documentInfo.properties.defaultCurrency.description = "gl-muc \u2014 ISO 4217 currency code";
    expect(glNamesNotInTheRecommendation(broken)).toEqual(["/properties/documentInfo/properties/defaultCurrency: gl-muc names no element"]);
  });

  it("passes a diya-gl: name and the schema's own file names", () => {
    expect([..."diya-gl:labels in diya-gl-book-v4".matchAll(GL_NAME)]).toEqual([]);
  });
});
