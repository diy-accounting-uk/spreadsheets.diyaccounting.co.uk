// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// The donate page's line about the packages: the days since 6 April of the
// current tax year on which packages/ changed, the latest of them, and the
// tax year whose rates the newest packages carry, read from git log.

import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { packageFactsLine, readPackageFacts, taxYearStart } from "../../scripts/package-facts.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
// git log of packages/ walks the whole history on a full clone, which under
// load takes longer than vitest's default limit.
const GIT_LOG_TIMEOUT_MS = 60000;
const DIRS = [
  "GB Accounts Basic Sole Trader 2026-04-05 (Apr26) Excel 2007",
  "GB Accounts Self Employed 2027-04-05 (Apr27) Excel 2007",
  "GB Accounts Company 2028-01-31 (Jan28) Excel 2007",
];

describe("the packages' line", () => {
  it("starts the tax year on 6 April", () => {
    expect(taxYearStart(new Date("2026-12-13T12:00:00Z"))).toBe("2026-04-06");
    expect(taxYearStart(new Date("2027-04-05T12:00:00Z"))).toBe("2026-04-06");
    expect(taxYearStart(new Date("2027-04-06T00:00:00Z"))).toBe("2027-04-06");
  });

  it("counts each day once, names the latest, and takes the rates from the newest year-to-5-April package", () => {
    const line = packageFactsLine({
      changeDays: ["2026-12-10", "2026-04-20", "2026-12-10", "2026-03-31", "2026-07-01"],
      packageDirs: DIRS,
      today: new Date("2026-12-13T12:00:00Z"),
    });
    expect(line).toBe(
      "We have updated the packages on 3 days since 6 April 2026, most recently on 10 December. They use the 2026-27 rates.",
    );
  });

  it("says one day in the singular", () => {
    const line = packageFactsLine({ changeDays: ["2026-04-06"], packageDirs: DIRS, today: new Date("2026-05-01T00:00:00Z") });
    expect(line).toBe("We have updated the packages on 1 day since 6 April 2026, most recently on 6 April. They use the 2026-27 rates.");
  });

  it("says no change has come yet between 6 April and the first change of the tax year, naming the last one", () => {
    const line = packageFactsLine({
      changeDays: [],
      lastChangeDay: "2026-03-30",
      packageDirs: DIRS,
      today: new Date("2026-04-06T08:00:00Z"),
    });
    expect(line).toBe(
      "We have not updated the packages since 6 April 2026. The latest update was on 30 March 2026. They use the 2026-27 rates.",
    );
  });

  it("refuses when git log gives no change to packages/ at all", () => {
    expect(() => packageFactsLine({ changeDays: [], packageDirs: DIRS, today: new Date("2026-12-13T12:00:00Z") })).toThrow(
      "git log shows no change to packages/",
    );
  });

  it("refuses when packages/ holds no tax-year package", () => {
    expect(() =>
      packageFactsLine({
        changeDays: ["2026-12-10"],
        packageDirs: ["GB Accounts Company 2028-01-31 (Jan28) Excel 2007"],
        today: new Date("2026-12-13T12:00:00Z"),
      }),
    ).toThrow("packages/ holds no tax-year package");
  });

  it(
    "reads this repository's history, or refuses a shallow clone",
    () => {
      const shallow = execFileSync("git", ["rev-parse", "--is-shallow-repository"], { cwd: ROOT, encoding: "utf8" }).trim() === "true";
      if (shallow) {
        expect(() => readPackageFacts(ROOT, new Date())).toThrow("the clone is shallow");
      } else {
        expect(readPackageFacts(ROOT, new Date())).toMatch(
          /^We have updated the packages on \d+ days? since 6 April \d{4}, most recently on \d{1,2} [A-Z][a-z]+\. They use the \d{4}-\d{2} rates\.$/,
        );
      }
    },
    GIT_LOG_TIMEOUT_MS,
  );
});
