// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parse as parseTOML } from "smol-toml";
import { buildKnowledgeBase, renderKnowledgeBaseToml } from "../../app/lib/knowledge-base.js";

const PUBLIC_DIR = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const read = (file) => fs.readFileSync(path.join(PUBLIC_DIR, file), "utf8");

const articles = fs
  .readdirSync(path.join(PUBLIC_DIR, "articles"))
  .filter((file) => file.endsWith(".html"))
  .map((file) => ({ id: file.replace(/\.html$/, ""), html: read(`articles/${file}`) }));
const search = parseTOML(fs.readFileSync(path.join(process.cwd(), "app/data/knowledge-base-search.toml"), "utf8")).article;
const knowledgeBase = buildKnowledgeBase(articles, search);
const updates = parseTOML(read("recently-updated.toml")).entry;

async function renderedList() {
  const files = { "recently-updated.toml": read("recently-updated.toml"), "knowledge-base.toml": renderKnowledgeBaseToml(knowledgeBase) };
  const container = { innerHTML: "" };
  const run = new Function(
    "document",
    "fetch",
    "window",
    `${read("lib/toml-parser.js")}\nconst TomlParser = window.TomlParser;\n${read("lib/recently-updated-page.js")}`,
  );
  run({ getElementById: () => container }, async (file) => ({ text: async () => files[file] }), {});
  await expect.poll(() => container.innerHTML).not.toBe("");
  return [...container.innerHTML.matchAll(/href="articles\/([^"]+)\.html".*?kb-item-title">(.*?)<\/span>/g)].map(([, id, title]) => [
    id,
    title,
  ]);
}

describe("the recently updated page", () => {
  it("shows each article by its title, newest first", async () => {
    const titles = new Map(knowledgeBase.map((article) => [article.id, article.question]));
    const newestFirst = [...updates].sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
    expect(await renderedList()).toEqual(newestFirst.map(({ article }) => [article, titles.get(article)]));
  });

  it("holds at most 20 entries", () => {
    expect(updates.length).toBeLessThanOrEqual(20);
  });
});
