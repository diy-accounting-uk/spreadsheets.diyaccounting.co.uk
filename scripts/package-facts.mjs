// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// package-facts.mjs — the donate page's line about the packages, read from
// the repository so it is never stale: the days since 6 April of the current
// tax year on which packages/ changed, the latest of them, and the tax year
// whose rates the newest packages carry.

import { execFileSync } from "child_process";
import { readdirSync } from "fs";
import { resolve } from "path";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// A tax-year package's folder ends its year on 5 April: "GB Accounts Self Employed 2027-04-05 (Apr27) ...".
const TAX_YEAR_PACKAGE = /^GB Accounts .+ (\d{4})-04-05 /;

/**
 * The 6 April the tax year holding `today` began on, as YYYY-MM-DD.
 * @param {Date} today
 * @returns {string}
 */
export function taxYearStart(today) {
  const year = today.getUTCFullYear();
  const beforeSixth = today.getUTCMonth() < 3 || (today.getUTCMonth() === 3 && today.getUTCDate() < 6);
  return `${beforeSixth ? year - 1 : year}-04-06`;
}

/**
 * The line, from the days packages/ changed and the package folder names.
 * @param {{changeDays: string[], packageDirs: string[], today: Date}} input -
 *   changeDays: the YYYY-MM-DD days since the tax year began on which packages/ changed
 * @returns {string}
 */
export function packageFactsLine({ changeDays, packageDirs, today }) {
  const start = taxYearStart(today);
  const days = [...new Set(changeDays.filter((day) => day >= start))].sort();
  if (days.length === 0) throw new Error(`package-facts: git log shows no change to packages/ since ${start}`);
  const yearEnds = packageDirs
    .map((dir) => dir.match(TAX_YEAR_PACKAGE))
    .filter(Boolean)
    .map((match) => Number(match[1]));
  if (yearEnds.length === 0) throw new Error("package-facts: packages/ holds no tax-year package");
  const ratesYearEnd = Math.max(...yearEnds);
  const latest = days[days.length - 1];
  const latestText = `${Number(latest.slice(8, 10))} ${MONTHS[Number(latest.slice(5, 7)) - 1]}`;
  const dayWord = days.length === 1 ? "day" : "days";
  return (
    `Updated on ${days.length} ${dayWord} since 6 April ${start.slice(0, 4)}, the latest on ${latestText}, ` +
    `with the ${ratesYearEnd - 1}-${String(ratesYearEnd).slice(2)} rates.`
  );
}

/**
 * The line for the repository at `root`, from git log of packages/. A shallow
 * clone has not got the days, so it is refused.
 * @param {string} root
 * @param {Date} today
 * @returns {string}
 */
export function readPackageFacts(root, today) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  if (git("rev-parse", "--is-shallow-repository") === "true") {
    throw new Error("package-facts: the clone is shallow, so git log cannot give the days packages/ changed");
  }
  const changeDays = git("log", "--format=%cs", `--since=${taxYearStart(today)}T00:00:00`, "--", "packages")
    .split("\n")
    .filter(Boolean);
  const packageDirs = readdirSync(resolve(root, "packages"));
  return packageFactsLine({ changeDays, packageDirs, today });
}
