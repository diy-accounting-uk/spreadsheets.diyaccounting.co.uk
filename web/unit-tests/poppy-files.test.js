// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const sites = [
  { name: "spreadsheets", host: "spreadsheets.diyaccounting.co.uk" },
  { name: "diya-gl", host: "diya-gl.co.uk" },
].map((site) => ({ ...site, dir: path.join(process.cwd(), "web", site.host, "public") }));

function readJson(site, file) {
  return JSON.parse(fs.readFileSync(path.join(site.dir, ".well-known", file), "utf-8"));
}

for (const site of sites) {
  describe(`Personal Agent Protocol files (${site.name})`, () => {
    it("poppy.json names the organisation and offers no sign-in, tasks or apis", () => {
      const poppy = readJson(site, "poppy.json");
      expect(poppy.protocol_version).toBe("1.0");
      expect(poppy.organization.name).toBeTruthy();
      expect(poppy.organization.domain).toBe(site.host);
      expect(poppy.web).toEqual({});
      expect(poppy).not.toHaveProperty("auth");
      expect(poppy).not.toHaveProperty("tasks");
      expect(poppy).not.toHaveProperty("apis");
    });

    it("the logo is an https URL of a file the site serves", () => {
      const logo = new URL(readJson(site, "poppy.json").organization.logo_uri);
      expect(logo.protocol).toBe("https:");
      expect(logo.host).toBe(site.host);
      expect(fs.existsSync(path.join(site.dir, decodeURIComponent(logo.pathname)))).toBe(true);
    });

    it("oauth-protected-resource names the site and no authorization server", () => {
      const metadata = readJson(site, "oauth-protected-resource");
      expect(metadata.resource).toBe(`https://${site.host}`);
      expect(metadata).not.toHaveProperty("authorization_servers");
    });
  });
}
