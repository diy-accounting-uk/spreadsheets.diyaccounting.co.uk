// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// diya-gl-projects.test.js — the project register and the project a line
// belongs to. Precision Code Ltd's book, as diya-gl/4, with a grant-funded
// project tagged on a purchase (TXN-0911) and a pay-run line (TXN-0074).

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { parse as parseTOML } from "smol-toml";
import { loadDiyaGlData } from "../lib/diya-gl-loader.js";
import { migrateToV4 } from "../lib/diya-gl-v4.js";
import { validateBook, validateLines } from "../lib/diya-gl-schema.js";
import { setProject, removeProject, setLineProject } from "../lib/diya-gl-edits.js";
import { rollForward } from "../lib/diya-gl-roll-forward.js";
import { TOOLS, createSession } from "../lib/mcp/diya-gl-tools.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const example = loadDiyaGlData(resolve(ROOT, "examples", "precision-code-ltd", "full"));
const { book, lines } = migrateToV4(example.book, example.lines);

const PURCHASE = "TXN-0911";
const PAY_RUN = "TXN-0074";
const SMART = {
  projectID: "SMART-1",
  name: "Route optimiser prototype",
  kind: "grant",
  funder: "Innovate UK",
  reference: "10012345",
  startDate: "2025-06-01",
  endDate: "2026-11-30",
};
const withProject = setProject(book, lines, { project: SMART });
const tagged = setLineProject(withProject, setLineProject(withProject, lines, { entryNumber: PURCHASE, projectID: "SMART-1" }), {
  entryNumber: PAY_RUN,
  projectID: "SMART-1",
});
const projectOf = (forLines, entryNumber) => forLines.find((line) => line.entryNumber === entryNumber)["diya-gl:projectID"];

describe("the project register", () => {
  it("holds a project the book validates", () => {
    expect(withProject.projects).toEqual([SMART]);
    expect(validateBook(withProject).errors).toEqual([]);
  });

  it("replaces a project by its projectID", () => {
    const renamed = setProject(withProject, lines, { project: { projectID: "SMART-1", name: "Route optimiser" } });
    expect(renamed.projects).toEqual([{ projectID: "SMART-1", name: "Route optimiser" }]);
  });

  it("refuses a projectID declared twice and a project ending before it starts", () => {
    expect(validateBook({ ...book, projects: [SMART, SMART] }).errors).toEqual([
      'projects: projectID "SMART-1" is declared more than once',
    ]);
    expect(() => setProject(book, lines, { project: { ...SMART, endDate: "2025-05-31" } })).toThrow(
      /SMART-1 ends on 2025-05-31, before it starts on 2025-06-01/,
    );
  });

  it("refuses a kind outside grant, research and development, and other", () => {
    expect(() => setProject(book, lines, { project: { ...SMART, kind: "loan" } })).toThrow(/would leave the book invalid/);
  });

  it("goes with the book into the next year", () => {
    const rateData = parseTOML(readFileSync(resolve(ROOT, "app", "data", "ltd-2027.toml"), "utf8"));
    expect(rollForward(withProject, lines, rateData).book.projects).toEqual([SMART]);
  });
});

describe("a line's project", () => {
  it("tags a purchase and a pay-run line, and the lines validate", () => {
    expect(projectOf(tagged, PURCHASE)).toBe("SMART-1");
    expect(projectOf(tagged, PAY_RUN)).toBe("SMART-1");
    expect(validateLines(tagged, withProject).errors).toEqual([]);
  });

  it("tags every line of an entry", () => {
    const leg = { ...lines.find((line) => line.entryNumber === PURCHASE), accountMainID: "2201", amount: 120 };
    const twoLegs = setLineProject(withProject, [...lines, leg], { entryNumber: PURCHASE, projectID: "SMART-1" });
    expect(twoLegs.filter((line) => line.entryNumber === PURCHASE).map((line) => line["diya-gl:projectID"])).toEqual([
      "SMART-1",
      "SMART-1",
    ]);
  });

  it("untags with null", () => {
    expect(projectOf(setLineProject(withProject, tagged, { entryNumber: PURCHASE, projectID: null }), PURCHASE)).toBeUndefined();
  });

  it("is refused for a project the register does not hold, by the edit and by the validator", () => {
    expect(() => setLineProject(withProject, lines, { entryNumber: PURCHASE, projectID: "NOPE" })).toThrow(
      /no project has projectID "NOPE"/,
    );
    expect(validateLines(tagged, book).errors).toEqual([
      expect.stringMatching(/\(TXN-0911\): diya-gl:projectID "SMART-1" does not match any projects\[\]\.projectID in book\.toml$/),
      expect.stringMatching(/\(TXN-0074\): diya-gl:projectID "SMART-1" does not match any projects\[\]\.projectID in book\.toml$/),
    ]);
  });

  it("keeps a project in the register while a line names it", () => {
    expect(() => removeProject(withProject, tagged, { projectID: "SMART-1" })).toThrow(/lines TXN-0911, TXN-0074 name it/);
    expect(removeProject(withProject, lines, { projectID: "SMART-1" }).projects).toBeUndefined();
  });
});

describe("the edit_lines tool", () => {
  it("adds a project and tags a line in one batch", async () => {
    const result = await TOOLS.edit_lines.handler(createSession(), {
      book,
      lines,
      edits: [
        { edit: "setProject", params: { project: SMART } },
        { edit: "setLineProject", params: { entryNumber: PURCHASE, projectID: "SMART-1" } },
      ],
    });
    expect(result.book.projects).toEqual([SMART]);
    expect(projectOf(result.lines, PURCHASE)).toBe("SMART-1");
  });
});
