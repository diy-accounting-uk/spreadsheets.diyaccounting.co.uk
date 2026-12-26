// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/analytics.test.js

import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const scriptContent = fs.readFileSync(path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public/lib/analytics.js"), "utf-8");

describe("web/spreadsheets.diyaccounting.co.uk/public/lib/analytics.js", () => {
  let headScripts;
  let dataLayerPushes;

  beforeEach(() => {
    headScripts = [];
    dataLayerPushes = [];

    global.localStorage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    };

    global.sessionStorage = {
      getItem: vi.fn(() => null),
    };

    // Node defines a getter-only global.navigator; vi.stubGlobal replaces it safely for the test.
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15" });

    global.document = {
      head: {
        appendChild: vi.fn((el) => headScripts.push(el)),
      },
      createElement: vi.fn(() => ({ async: false, src: "" })),
      readyState: "complete",
      referrer: "",
      addEventListener: vi.fn(),
      querySelectorAll: vi.fn(() => []),
    };

    global.window = global;
    global.window.location = {
      search: "",
      hostname: "spreadsheets.diyaccounting.co.uk",
      href: "https://spreadsheets.diyaccounting.co.uk/",
    };
    vi.stubGlobal("History", class {});
    global.History.prototype.pushState = vi.fn();
    global.History.prototype.replaceState = vi.fn();
    global.window.history = new global.History();
    global.window.addEventListener = vi.fn();
    delete global.dataLayer;
    delete global.gtag;

    global.console = { ...console, warn: vi.fn() };
  });

  it("configures the GA4 linker for the three shared-property hosts", () => {
    eval(scriptContent);
    dataLayerPushes = global.dataLayer;

    const configCall = dataLayerPushes.find((args) => args[0] === "config" && args[1] === "G-X4ZPD99X2K");
    expect(configCall[2]).toEqual({
      linker: { domains: ["diyaccounting.co.uk", "spreadsheets.diyaccounting.co.uk", "submit.diyaccounting.co.uk"] },
    });
  });

  it("sets the page's address without the book's id before the config call, and again on each history step", () => {
    global.window.location.href = "https://diya-gl.co.uk/bst.html?open=book-one&view=year&month=2026-04&gclid=click-1#book=figures";
    eval(scriptContent);
    const addresses = () =>
      global.dataLayer.filter((args) => args[0] === "set" && args[1].page_location).map((args) => args[1].page_location);
    const commands = global.dataLayer.map((args) => (args[0] === "set" && args[1].page_location ? "address" : args[0]));
    expect(addresses()).toEqual(["https://diya-gl.co.uk/bst.html?view=year&gclid=click-1"]);
    expect(commands.indexOf("address")).toBeLessThan(commands.indexOf("config"));

    global.window.location.href = "https://diya-gl.co.uk/bst.html?open=book-one&view=stock";
    global.window.history.pushState({ view: "stock" }, "", "?open=book-one&view=stock");
    expect(global.History.prototype.pushState).toHaveBeenCalledWith({ view: "stock" }, "", "?open=book-one&view=stock");
    expect(addresses().at(-1)).toBe("https://diya-gl.co.uk/bst.html?view=stock");
  });

  it("completes the page's history step when the tag throws", () => {
    eval(scriptContent);
    global.dataLayer.push = () => {
      throw new Error("analytics failed");
    };
    expect(() => global.window.history.replaceState(null, "", "?view=stock")).not.toThrow();
    expect(global.History.prototype.replaceState).toHaveBeenCalledWith(null, "", "?view=stock");
  });

  it("cleans the addresses of the tag's own events, and leaves the rest of each event", () => {
    eval(scriptContent);
    global.dataLayer.push({
      "event": "gtm.historyChange-v2",
      "gtm.oldUrl": "https://diya-gl.co.uk/bst.html?open=book-one",
      "gtm.newUrl": "https://diya-gl.co.uk/bst.html?open=book-one&view=stock",
      "gtm.elementUrl": "",
      "gtm.uniqueEventId": 3,
    });
    expect(global.dataLayer.at(-1)).toEqual({
      "event": "gtm.historyChange-v2",
      "gtm.oldUrl": "https://diya-gl.co.uk/bst.html",
      "gtm.newUrl": "https://diya-gl.co.uk/bst.html?view=stock",
      "gtm.elementUrl": "",
      "gtm.uniqueEventId": 3,
    });
  });

  it("refuses analytics and advertising storage until the visitor accepts", () => {
    eval(scriptContent);
    const denied = "denied";
    const defaults = global.dataLayer.find((args) => args[0] === "consent" && args[1] === "default");
    expect(defaults[2]).toEqual({ analytics_storage: denied, ad_storage: denied, ad_user_data: denied, ad_personalization: denied });
    expect(global.dataLayer.filter((args) => args[0] === "consent")).toHaveLength(1);
  });

  it("defines the GA4 linker domains constant", () => {
    const match = scriptContent.match(/const GA4_LINKER_DOMAINS = \[([\s\S]*?)];/);
    expect(match).not.toBeNull();
    const inlineDomains = match[1]
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => JSON.parse(entry));

    expect(inlineDomains).toHaveLength(3);
    expect(inlineDomains).toContain("diyaccounting.co.uk");
    expect(inlineDomains).toContain("spreadsheets.diyaccounting.co.uk");
    expect(inlineDomains).toContain("submit.diyaccounting.co.uk");
  });

  it("tags a plain visit as human", () => {
    eval(scriptContent);
    dataLayerPushes = global.dataLayer;

    expect(dataLayerPushes.some((args) => args[0] === "set" && args[1] === "user_properties" && args[2].visitor_kind === "human")).toBe(
      true,
    );
  });

  it("tags a behaviour-test visit as synthetic", () => {
    global.sessionStorage.getItem = vi.fn((key) => (key === "requestIdPrefix" ? "test_" : null));

    eval(scriptContent);
    dataLayerPushes = global.dataLayer;

    expect(dataLayerPushes.some((args) => args[0] === "set" && args[1] === "user_properties" && args[2].visitor_kind === "synthetic")).toBe(
      true,
    );
  });

  it("tags a canary visit as bot", () => {
    global.navigator.userAgent = "DIYAccounting-Probe-Monitor/1.0";

    eval(scriptContent);
    dataLayerPushes = global.dataLayer;

    expect(dataLayerPushes.some((args) => args[0] === "set" && args[1] === "user_properties" && args[2].visitor_kind === "bot")).toBe(true);
  });

  function fakeAnchor(href) {
    let currentHref = href;
    return {
      getAttribute: vi.fn(() => currentHref),
      setAttribute: vi.fn((name, value) => {
        if (name === "href") currentHref = value;
      }),
    };
  }

  const storedValues = (values) => vi.fn((key) => values[key] ?? null);

  const NO_ANSWER = {};
  const DECLINED = { "consent.analytics": "declined" };
  const ACCEPTED = { "consent.analytics": "granted" };

  function leavePage() {
    for (const [name, listener] of global.window.addEventListener.mock.calls) if (name === "pagehide") listener();
  }

  const measuredPageAddress = () => global.dataLayer.find((args) => args[0] === "set" && args[1].page_location)[1].page_location;

  describe("an arrival from Google's AI answers", () => {
    it("is stored as Google's AI answer when no utm_ parameter names a source", () => {
      global.localStorage.getItem = storedValues(ACCEPTED);
      global.window.location.search = "?googsrc=ai-uk&gclid=click-1";

      eval(scriptContent);

      const stored = JSON.parse(global.localStorage.setItem.mock.calls[0][1]);
      expect(stored).toEqual({ utm_source: "google", utm_medium: "ai-answer", gclid: "click-1", landedAt: expect.any(Number) });
    });

    it.each([
      ["a utm_ parameter names the source", "?googsrc=ai-uk&utm_campaign=launch", { utm_campaign: "launch" }],
      ["the tag has another value", "?googsrc=maps&ref=partner1", { ref: "partner1" }],
    ])("is not read when %s", (_, search, source) => {
      global.localStorage.getItem = storedValues(ACCEPTED);
      global.window.location.search = search;

      eval(scriptContent);

      const stored = JSON.parse(global.localStorage.setItem.mock.calls[0][1]);
      expect(stored).toEqual({ ...source, landedAt: expect.any(Number) });
    });

    it("is measured in the page's address, and Google's own tag is left out", () => {
      global.window.location.href = "https://spreadsheets.diyaccounting.co.uk/?googsrc=ai-uk&open=book-one";
      eval(scriptContent);
      expect(measuredPageAddress()).toBe("https://spreadsheets.diyaccounting.co.uk/?utm_source=google&utm_medium=ai-answer");
    });

    it("leaves the campaign of the page's address as it is", () => {
      global.window.location.href = "https://spreadsheets.diyaccounting.co.uk/?utm_source=news&googsrc=ai-uk";
      eval(scriptContent);
      expect(measuredPageAddress()).toBe("https://spreadsheets.diyaccounting.co.uk/?utm_source=news");
    });
  });

  describe("consent to store the source", () => {
    it.each([
      ["has not answered", NO_ANSWER],
      ["declined", DECLINED],
    ])("stores nothing for a visitor who %s, on arrival or on leaving", (_, values) => {
      global.localStorage.getItem = storedValues(values);
      global.window.location.search = "?googsrc=ai-uk&utm_term=vat&gclid=click-1";

      eval(scriptContent);
      leavePage();

      expect(global.localStorage.setItem).not.toHaveBeenCalled();
    });

    it("stores this landing's source for a visitor who accepts before leaving the page", () => {
      global.window.location.search = "?googsrc=ai-uk";
      eval(scriptContent);
      global.localStorage.getItem = storedValues(ACCEPTED);
      global.window.location.search = "";
      leavePage();

      expect(global.localStorage.setItem).toHaveBeenCalledTimes(1);
      expect(JSON.parse(global.localStorage.setItem.mock.calls[0][1])).toMatchObject({ utm_source: "google", utm_medium: "ai-answer" });
    });

    it("stores once for a visitor who had accepted, so a page left open cannot replace a later source", () => {
      global.localStorage.getItem = storedValues(ACCEPTED);
      global.window.location.search = "?utm_source=ads";

      eval(scriptContent);
      leavePage();

      expect(global.localStorage.setItem).toHaveBeenCalledTimes(1);
    });
  });

  describe("acquisition source capture", () => {
    beforeEach(() => {
      global.localStorage.getItem = storedValues(ACCEPTED);
    });

    it("captures utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid and ref at landing", () => {
      global.window.location.search =
        "?utm_source=newsletter&utm_medium=email&utm_campaign=launch&utm_content=cta&utm_term=vat&gclid=abc123&ref=partner1";

      eval(scriptContent);

      expect(global.localStorage.setItem).toHaveBeenCalledTimes(1);
      const [key, value] = global.localStorage.setItem.mock.calls[0];
      expect(key).toBe("acquisition.source");
      const stored = JSON.parse(value);
      expect(stored).toMatchObject({
        utm_source: "newsletter",
        utm_medium: "email",
        utm_campaign: "launch",
        utm_content: "cta",
        utm_term: "vat",
        gclid: "abc123",
        ref: "partner1",
      });
      expect(typeof stored.landedAt).toBe("number");
    });

    it("leaves the stored source alone on an untagged landing", () => {
      global.window.location.search = "";

      eval(scriptContent);

      expect(global.localStorage.setItem).not.toHaveBeenCalled();
    });

    it("replaces the stored source when a new tagged landing arrives", () => {
      global.localStorage.getItem = storedValues({
        ...ACCEPTED,
        "acquisition.source": JSON.stringify({ utm_source: "old", utm_medium: "email", landedAt: Date.now() }),
      });
      global.window.location.search = "?utm_source=ads&utm_medium=cpc";

      eval(scriptContent);

      expect(global.localStorage.setItem).toHaveBeenCalledTimes(1);
      const stored = JSON.parse(global.localStorage.setItem.mock.calls[0][1]);
      expect(stored.utm_source).toBe("ads");
      expect(stored.utm_medium).toBe("cpc");
    });
  });

  describe("Submit link decoration", () => {
    it("decorates a link into Submit with the stored source", () => {
      global.localStorage.getItem = vi.fn(() => JSON.stringify({ utm_source: "diya-gl", utm_medium: "referral", landedAt: Date.now() }));
      const anchor = fakeAnchor("https://submit.diyaccounting.co.uk/");
      global.document.querySelectorAll = vi.fn(() => [anchor]);

      eval(scriptContent);

      expect(anchor.setAttribute).toHaveBeenCalledWith(
        "href",
        "https://submit.diyaccounting.co.uk/?utm_source=diya-gl&utm_medium=referral",
      );
    });

    it("does not decorate a link into another host", () => {
      global.localStorage.getItem = vi.fn(() => JSON.stringify({ utm_source: "diya-gl", utm_medium: "referral", landedAt: Date.now() }));
      const anchor = fakeAnchor("https://diyaccounting.co.uk/");
      global.document.querySelectorAll = vi.fn(() => [anchor]);

      eval(scriptContent);

      expect(anchor.setAttribute).not.toHaveBeenCalled();
    });

    it("falls back to this site's own source and referral medium when nothing is stored", () => {
      global.window.location.hostname = "spreadsheets.diyaccounting.co.uk";
      const anchor = fakeAnchor("https://submit.diyaccounting.co.uk/");
      global.document.querySelectorAll = vi.fn(() => [anchor]);

      eval(scriptContent);

      expect(anchor.setAttribute).toHaveBeenCalledWith(
        "href",
        "https://submit.diyaccounting.co.uk/?utm_source=spreadsheets&utm_medium=referral",
      );
    });

    it("falls back to diya-gl as the source on the diya-gl.co.uk copy of this file", () => {
      global.window.location.hostname = "diya-gl.co.uk";
      const anchor = fakeAnchor("https://submit.diyaccounting.co.uk/");
      global.document.querySelectorAll = vi.fn(() => [anchor]);

      eval(scriptContent);

      expect(anchor.setAttribute).toHaveBeenCalledWith(
        "href",
        "https://submit.diyaccounting.co.uk/?utm_source=diya-gl&utm_medium=referral",
      );
    });

    it("never overwrites a parameter the link already carries", () => {
      global.localStorage.getItem = vi.fn(() => JSON.stringify({ utm_source: "diya-gl", utm_medium: "referral", landedAt: Date.now() }));
      const anchor = fakeAnchor("https://submit.diyaccounting.co.uk/?utm_source=manual");
      global.document.querySelectorAll = vi.fn(() => [anchor]);

      eval(scriptContent);

      expect(anchor.setAttribute).toHaveBeenCalledWith("href", "https://submit.diyaccounting.co.uk/?utm_source=manual&utm_medium=referral");
    });

    it("ignores a stored source older than 90 days", () => {
      const staleLandedAt = Date.now() - 91 * 24 * 60 * 60 * 1000;
      global.localStorage.getItem = vi.fn(() => JSON.stringify({ utm_source: "old-campaign", landedAt: staleLandedAt }));
      const anchor = fakeAnchor("https://submit.diyaccounting.co.uk/");
      global.document.querySelectorAll = vi.fn(() => [anchor]);

      eval(scriptContent);

      expect(anchor.setAttribute).toHaveBeenCalledWith(
        "href",
        "https://submit.diyaccounting.co.uk/?utm_source=spreadsheets&utm_medium=referral",
      );
    });

    it.each(["click", "auxclick", "contextmenu"])("decorates a link that the page added after it was ready, on %s", (eventName) => {
      vi.stubGlobal("Element", class {});
      const anchor = fakeAnchor("https://submit.diyaccounting.co.uk/accounting/ltd.html?new=1&company=06846849");
      const words = Object.assign(new global.Element(), { closest: vi.fn(() => anchor) });

      eval(scriptContent);
      const [, listener, capture] = global.document.addEventListener.mock.calls.find(([name]) => name === eventName);
      listener({ target: words });

      expect(words.closest).toHaveBeenCalledWith("a[href]");
      expect(capture).toBe(true);
      expect(anchor.getAttribute("href")).toBe(
        "https://submit.diyaccounting.co.uk/accounting/ltd.html?new=1&company=06846849&utm_source=spreadsheets&utm_medium=referral",
      );
    });

    it("leaves a click that is not on a link alone", () => {
      vi.stubGlobal("Element", class {});
      eval(scriptContent);
      const [, listener] = global.document.addEventListener.mock.calls.find(([name]) => name === "click");

      expect(() => listener({ target: Object.assign(new global.Element(), { closest: () => null }) })).not.toThrow();
      expect(() => listener({ target: global.document })).not.toThrow();
    });

    it("carries this landing's source when the visitor's consent does not let it be stored", () => {
      global.window.location.search = "?googsrc=ai-uk";
      const anchor = fakeAnchor("https://submit.diyaccounting.co.uk/bundles.html");
      global.document.querySelectorAll = vi.fn(() => [anchor]);

      eval(scriptContent);

      expect(anchor.setAttribute).toHaveBeenCalledWith(
        "href",
        "https://submit.diyaccounting.co.uk/bundles.html?utm_source=google&utm_medium=ai-answer",
      );
      expect(global.localStorage.setItem).not.toHaveBeenCalled();
    });

    it("waits for DOMContentLoaded before decorating when the document is still loading", () => {
      global.document.readyState = "loading";
      const anchor = fakeAnchor("https://submit.diyaccounting.co.uk/");
      global.document.querySelectorAll = vi.fn(() => [anchor]);

      eval(scriptContent);

      expect(global.document.querySelectorAll).not.toHaveBeenCalled();
      expect(global.document.addEventListener).toHaveBeenCalledWith("DOMContentLoaded", expect.any(Function));
    });
  });
});
