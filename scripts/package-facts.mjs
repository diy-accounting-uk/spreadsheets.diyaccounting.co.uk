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
 * Between 6 April and the first change of the new tax year the line says no
 * change has come yet and names the last one before it.
 * @param {{changeDays: string[], lastChangeDay?: string, packageDirs: string[], today: Date}} input -
 *   changeDays: the YYYY-MM-DD days since the tax year began on which packages/ changed;
 *   lastChangeDay: the YYYY-MM-DD day of the latest change to packages/ at any time
 * @returns {string}
 */
export function packageFactsLine({ changeDays, lastChangeDay, packageDirs, today }) {
  const start = taxYearStart(today);
  const days = [...new Set(changeDays.filter((day) => day >= start))].sort();
  if (days.length === 0 && !lastChangeDay) throw new Error("package-facts: git log shows no change to packages/");
  const yearEnds = packageDirs
    .map((dir) => dir.match(TAX_YEAR_PACKAGE))
    .filter(Boolean)
    .map((match) => Number(match[1]));
  if (yearEnds.length === 0) throw new Error("package-facts: packages/ holds no tax-year package");
  const ratesYearEnd = Math.max(...yearEnds);
  const rates = `${ratesYearEnd - 1}-${String(ratesYearEnd).slice(2)}`;
  if (days.length === 0) {
    return `We have not updated the packages since 6 April ${start.slice(0, 4)}. The latest update was on ${dayText(lastChangeDay, true)}. They use the ${rates} rates.`;
  }
  const dayWord = days.length === 1 ? "day" : "days";
  return `We have updated the packages on ${days.length} ${dayWord} since 6 April ${start.slice(0, 4)}, most recently on ${dayText(days[days.length - 1])}. They use the ${rates} rates.`;
}

function dayText(day, withYear = false) {
  return `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}${withYear ? ` ${day.slice(0, 4)}` : ""}`;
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
  const lastChangeDay = git("log", "-1", "--format=%cs", "--", "packages");
  const packageDirs = readdirSync(resolve(root, "packages"));
  return packageFactsLine({ changeDays, lastChangeDay, packageDirs, today });
}
