// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/site-measured-address.browser.test.js
//
// The page addresses that reach Google Analytics and CloudWatch RUM, read off the requests the page
// makes. The address of a person's own DIYA-GL book names it, so no request may carry its id.
// Stand-ins take the place of gtag.js and the RUM client, so no test depends on reaching either.
// GTAG_STAND_IN sends what gtag.js sends: a page view for the config call, one for each history
// step and one event for each outbound link, the last two with whole addresses it reads itself. It
// also sends the words of a search parameter that it finds in the address.

import { test, expect } from "@playwright/test";
import path from "node:path";
import { startEmbeddedServer, startStaticServer } from "./serve.js";
import { openView } from "./diya-gl-views.js";

const SPREADSHEETS_DIR = path.join(process.cwd(), "web/spreadsheets.diyaccounting.co.uk/public");
const DIYA_GL_DIR = path.join(process.cwd(), "web/diya-gl.co.uk/public");
const DIYA_GL_HEADERS = path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json");
const COLLECT_URL = "https://www.google-analytics.com/g/collect";
const RUM_CONFIG = {
  appMonitorId: "11111111-1111-1111-1111-111111111111",
  identityPoolId: "us-east-1:22222222-2222-2222-2222-222222222222",
  guestRoleArn: "arn:aws:iam::064390746177:role/ci-spreadsheets-RumGuestRole",
  region: "eu-west-2",
};

const GTAG_STAND_IN = `(() => {
  const settings = {};
  const send = (name, params) => {
    const hit = { dl: location.href, dr: document.referrer, ...settings, ...params };
    const query = new URLSearchParams({ en: name, dl: hit.page_location || hit.dl, dr: hit.page_referrer || hit.dr });
    if (hit.link_url) query.set("ep.link_url", hit.link_url);
    if (hit.search_term) query.set("ep.search_term", hit.search_term);
    fetch("${COLLECT_URL}?" + query, { method: "POST", keepalive: true, mode: "no-cors" });
  };
  const run = (entry) => {
    if (entry[0] === "set" && typeof entry[1] === "object") Object.assign(settings, entry[1]);
    if (entry[0] === "config") {
      send("page_view", {});
      const words = ["q", "s", "search", "query", "keyword"].map((name) => new URLSearchParams(location.search).get(name)).find(Boolean);
      if (words) send("view_search_results", { search_term: words });
    }
    if (entry[0] === "event") send(entry[1], {});
    if (entry.event === "gtm.historyChange-v2")
      send("page_view", { page_location: entry["gtm.newUrl"], page_referrer: entry["gtm.oldUrl"] });
    if (entry.event === "gtm.linkClick") send("click", { link_url: entry["gtm.elementUrl"] });
  };
  const queue = dataLayer.push;
  dataLayer.push = (...entries) => {
    queue.apply(dataLayer, entries);
    entries.forEach(run);
  };
  dataLayer.slice(0).forEach(run);
  let shown = location.href;
  const onStep = () => {
    if (location.href === shown) return;
    dataLayer.push({ event: "gtm.historyChange-v2", "gtm.oldUrl": shown, "gtm.newUrl": location.href });
    shown = location.href;
  };
  for (const method of ["pushState", "replaceState"]) {
    const step = history[method];
    history[method] = function (...args) {
      step.apply(history, args);
      onStep();
    };
  }
  addEventListener("popstate", onStep);
  addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (link && link.hostname !== location.hostname) dataLayer.push({ event: "gtm.linkClick", "gtm.elementUrl": link.href });
  });
})();`;

const RUM_STAND_IN = `fetch("https://dataplane.rum." + window.__RUM_CONFIG__.region + ".amazonaws.com/appmonitors/test", {
  method: "POST", mode: "no-cors", body: JSON.stringify({ pageId: location.pathname, referrer: document.referrer }),
});`;

let diyaGl;
let submit;
let spreadsheets;

test.beforeAll(async () => {
  diyaGl = await startStaticServer(DIYA_GL_DIR, DIYA_GL_HEADERS);
  submit = await startEmbeddedServer();
  spreadsheets = await startStaticServer(SPREADSHEETS_DIR);
});

test.afterAll(async () => {
  await diyaGl.close();
  await submit.close();
  await spreadsheets.close();
});

// Every request to another host, answered here. A Google Analytics request holds one event in its
// query, or several in its body, one to a line.
async function recordMeasurement(page, rumRegion = RUM_CONFIG.region) {
  const googleHits = [];
  const rumBodies = [];
  await page.addInitScript(() => localStorage.setItem("consent.analytics", "granted"));
  await page.route("**/lib/rum-config.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.__RUM_CONFIG__ = ${JSON.stringify({ ...RUM_CONFIG, region: rumRegion })};`,
    }),
  );
  await page.context().route(
    (url) => url.hostname !== "127.0.0.1" && url.hostname !== "localhost",
    (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === "www.googletagmanager.com") return route.fulfill({ contentType: "text/javascript", body: GTAG_STAND_IN });
      if (url.hostname === "client.rum.us-east-1.amazonaws.com")
        return route.fulfill({ contentType: "text/javascript", body: RUM_STAND_IN });
      if (url.href.startsWith(COLLECT_URL)) {
        const lines = (route.request().postData() || "").split(/\r?\n/).filter(Boolean);
        for (const line of lines.length ? lines : [""])
          googleHits.push(Object.fromEntries(new URLSearchParams(`${url.search}${line && `&${line}`}`)));
      }
      if (url.hostname.startsWith("dataplane.rum.")) rumBodies.push(JSON.parse(route.request().postData()));
      return route.fulfill({ status: 204, body: "" });
    },
  );
  return { googleHits, rumBodies };
}

const searchesOf = (hits, name) => hits.filter((hit) => hit.en === name).map((hit) => new URL(hit.dl).search);

function expectNoneToName(measurement, words) {
  const sent = JSON.stringify(measurement);
  for (const word of words) expect(sent).not.toContain(word);
}

test.describe("the addresses sent to the analytics services", () => {
  test("a person's own book is never named, on arrival, at each view, on Back and on an event", async ({ page }) => {
    const measurement = await recordMeasurement(page);
    await page.goto(`${diyaGl.baseUrl}/bst.html`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Start a new book" }).click();
    await page.locator("#new-book-name").fill("Acorn Trading");
    await page.locator("#new-book-year-end").fill("2026-03-31");
    await page.getByRole("button", { name: "Create book" }).click();
    await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
    const bookId = await page.evaluate(() => window.DiyaGlPage.bookId);
    await expect.poll(() => new URL(page.url()).search).toContain(`open=${bookId}`);

    await openView(page, "profit-loss");
    await expect.poll(() => searchesOf(measurement.googleHits, "page_view"), { timeout: 15_000 }).toContain("?view=profit-loss");
    await page.goBack();
    await expect.poll(() => searchesOf(measurement.googleHits, "page_view").at(-1), { timeout: 15_000 }).toBe("?view=year");

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#app-title")).toContainText("Acorn Trading", { timeout: 30_000 });
    await expect.poll(() => searchesOf(measurement.googleHits, "book_loaded"), { timeout: 15_000 }).toContain("?view=year");
    expectNoneToName(measurement, [bookId, "open=", "month=", "Acorn"]);
  });

  // RUM runs on the DIYA-GL pages under Submit's /accounting/: diya-gl.co.uk's own policy has no RUM host.
  test("the next page's referrer does not name the book, for Google Analytics or for RUM", async ({ page }) => {
    const measurement = await recordMeasurement(page);
    await page.goto(`${submit.accountingUrl}/index.html`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      window.history.replaceState(null, "", "?open=book-one&view=year&month=2026-04");
      window.location.href = "se.html";
    });
    await page.waitForURL("**/se.html");

    const referrer = `${submit.accountingUrl}/index.html?view=year`;
    await expect
      .poll(() => measurement.googleHits.find((hit) => new URL(hit.dl).pathname === "/accounting/se.html")?.dr, { timeout: 15_000 })
      .toBe(referrer);
    await expect.poll(() => measurement.rumBodies.find((body) => body.pageId === "/accounting/se.html")?.referrer).toBe(referrer);
    expectNoneToName(measurement, ["book-one", "month="]);
  });

  test("an outbound link's address does not name the book, and the link itself still does", async ({ page }) => {
    const measurement = await recordMeasurement(page);
    await page.goto(`${diyaGl.baseUrl}/index.html`, { waitUntil: "load" });
    await page.evaluate(() => {
      const link = document.createElement("a");
      link.id = "outbound";
      link.href = "https://submit.diyaccounting.co.uk/vat.html?open=book-one#figures";
      link.textContent = "Outbound";
      link.target = "_blank";
      document.body.prepend(link);
    });
    await page.locator("#outbound").click();

    await expect
      .poll(() => measurement.googleHits.find((hit) => hit.en === "click")?.["ep.link_url"], { timeout: 15_000 })
      .toBe("https://submit.diyaccounting.co.uk/vat.html?utm_source=spreadsheets&utm_medium=referral");
    expect(await page.locator("#outbound").getAttribute("href")).toContain("open=book-one");
  });

  test("the spreadsheets site sends the campaign and the product, and drops every other parameter and the hash", async ({ page }) => {
    const measurement = await recordMeasurement(page);
    const kept = "example=bst-scenario-basic&product=BasicSoleTrader&view=year&utm_source=news&utm_medium=email&gclid=click-1";
    await page.goto(`${spreadsheets.baseUrl}/index.html?${kept}&open=book-one&filename=my-books.zip&amount=1234#book=figures`, {
      waitUntil: "domcontentloaded",
    });

    await expect
      .poll(() => measurement.googleHits.map((hit) => hit.dl)[0], { timeout: 15_000 })
      .toBe(`${spreadsheets.baseUrl}/index.html?${kept}`);
    expectNoneToName(measurement, ["book-one", "my-books", "1234", "figures"]);
  });

  test("an arrival from Google's AI answers is measured with its source, and a declined one leaves nothing in the browser", async ({
    page,
  }) => {
    const measurement = await recordMeasurement(page);
    await page.addInitScript(() => localStorage.setItem("consent.analytics", "declined"));
    await page.goto(`${spreadsheets.baseUrl}/index.html?googsrc=ai-uk`, { waitUntil: "load" });
    await expect
      .poll(() => measurement.googleHits.map((hit) => hit.dl)[0], { timeout: 15_000 })
      .toBe(`${spreadsheets.baseUrl}/index.html?utm_source=google&utm_medium=ai-answer`);
    await page.goto(`${spreadsheets.baseUrl}/download.html`, { waitUntil: "load" });
    const { origins } = await page.context().storageState();
    expect(origins.flatMap((origin) => origin.localStorage)).toEqual([{ name: "consent.analytics", value: "declined" }]);
  });

  test("what a person types in the search is never sent, from the help page's field, at each change, or as the next page's referrer", async ({
    page,
  }) => {
    // The region that the spreadsheets site's own policy lets RUM reach.
    const measurement = await recordMeasurement(page, "us-east-1");
    await page.goto(`${spreadsheets.baseUrl}/guides/index.html`, { waitUntil: "load" });
    await page.getByLabel("Search the guides, the courses and the articles").fill("overdraft Marigold");
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/\/knowledge-base\.html\?find=overdraft\+Marigold$/);
    const searchPage = `${spreadsheets.baseUrl}/knowledge-base.html`;
    await expect.poll(() => measurement.googleHits.map((hit) => hit.dl), { timeout: 15_000 }).toContain(searchPage);

    const before = measurement.googleHits.length;
    await page.locator("#kb-search").fill("director's loan");
    await expect(page).toHaveURL(/find=director/);
    await expect.poll(() => measurement.googleHits.length, { timeout: 15_000 }).toBeGreaterThan(before);

    await page.locator("#article-list a.kb-result").first().click();
    await expect(page).toHaveURL(/\/guides\//);
    const guidePage = new URL(page.url()).pathname;
    await expect
      .poll(() => measurement.googleHits.findLast((hit) => new URL(hit.dl).pathname === guidePage)?.dr, { timeout: 15_000 })
      .toBe(searchPage);
    await expect.poll(() => measurement.rumBodies.find((body) => body.pageId === guidePage)?.referrer).toBe(searchPage);
    expectNoneToName(measurement, ["Marigold", "overdraft", "director", "find="]);
  });
});
