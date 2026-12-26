// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Google Analytics 4 — Spreadsheets (spreadsheets.diyaccounting.co.uk)
// Measurement ID: G-X4ZPD99X2K
window.dataLayer = window.dataLayer || [];
function gtag() {
  dataLayer.push(arguments);
}

// The address of a person's own DIYA-GL book names it (?open=<id>), and other parameters and the
// hash can carry their figures. Only these parameters, and any utm_ one, go to an analytics service:
// what the page shows, and the click ids an advert adds.
const MEASURED_ADDRESS_PARAM_NAMES = ["example", "product", "view", "gclid", "gbraid", "wbraid", "msclkid"];

// Google puts googsrc=ai-uk on the unpaid links of its AI answers in the UK, and no utm_ parameter.
function nameAiAnswerSource(searchParams) {
  if (searchParams.get("googsrc") !== "ai-uk") return;
  if ([...searchParams.keys()].some((name) => name.startsWith("utm_"))) return;
  searchParams.set("utm_source", "google");
  searchParams.set("utm_medium", "ai-answer");
}

function measuredAddress(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return "";
  }
  url.hash = "";
  nameAiAnswerSource(url.searchParams);
  for (const name of [...url.searchParams.keys()]) {
    if (!MEASURED_ADDRESS_PARAM_NAMES.includes(name) && !name.startsWith("utm_")) url.searchParams.delete(name);
  }
  return url.href;
}

// gtag.js and the RUM client each read document.referrer themselves, and a page of this site that
// showed a book leaves its whole address there.
const measuredReferrer = measuredAddress(document.referrer);
Object.defineProperty(document, "referrer", { configurable: true, get: () => measuredReferrer });

// The page's own history calls run this, so a fault in the tag must not reach them.
function measurePageLocation() {
  try {
    gtag("set", { page_location: measuredAddress(window.location.href) });
  } catch (error) {
    console.warn("Failed to set the measured page address:", error);
  }
}

// gtag.js sends events of its own (a page view on each history step, a form start, an outbound
// click) with addresses that override page_location. It queues them here first, under these names.
const TAG_ADDRESS_KEYS = ["gtm.newUrl", "gtm.oldUrl", "gtm.elementUrl"];
window.dataLayer.push = function (...entries) {
  for (const entry of entries) {
    for (const key of TAG_ADDRESS_KEYS) {
      if (typeof entry[key] === "string") entry[key] = measuredAddress(entry[key]);
    }
  }
  return Array.prototype.push.apply(this, entries);
};

for (const method of ["pushState", "replaceState"]) {
  window.history[method] = function (...step) {
    // Looked up on each call, because the RUM client patches the prototype later.
    History.prototype[method].apply(window.history, step);
    measurePageLocation();
  };
}
window.addEventListener("popstate", measurePageLocation);
gtag("consent", "default", {
  analytics_storage: "denied",
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
});
// A returning visitor who already accepted the cookie banner shouldn't have
// to accept it again on every page — apply their saved choice straight away.
try {
  if (localStorage.getItem("consent.analytics") === "granted") {
    gtag("consent", "update", { analytics_storage: "granted" });
  }
} catch (error) {
  console.warn("Failed to read analytics consent from localStorage:", error);
}

// The three hosts sharing GA4 property 523400333, so a visit that starts on
// one and continues on another stays one session instead of two.
const GA4_LINKER_DOMAINS = ["diyaccounting.co.uk", "spreadsheets.diyaccounting.co.uk", "submit.diyaccounting.co.uk"];

gtag("js", new Date());
measurePageLocation();
gtag("config", "G-X4ZPD99X2K", { linker: { domains: GA4_LINKER_DOMAINS } });

// This is a plain script, loaded before any module, so it keeps its own copy of the same
// crawler/agent list and the same behaviour-test marker Submit's web/public/lib/analytics.js
// classifies visits with (kept in step by web/unit-tests/analytics.test.js).
const GA4_BOT_USER_AGENT_PATTERNS = [
  "googlebot",
  "bingbot",
  "applebot",
  "slurp",
  "duckduckbot",
  "baiduspider",
  "yandexbot",
  "claudedesktop",
  "chatgpt-user",
  "perplexity-user",
  "google-extended",
  "diyaccounting-probe-monitor",
];

// Classifies this session for the visitor panels: "bot" for crawlers, AI agents and the
// canaries; "synthetic" for the behaviour-test suites, which mark themselves by setting
// requestIdPrefix in sessionStorage; "human" otherwise.
function classifyVisitorKindForGa4() {
  let userAgent = "";
  try {
    userAgent = (navigator.userAgent || "").toLowerCase();
  } catch {
    userAgent = "";
  }
  if (GA4_BOT_USER_AGENT_PATTERNS.some((pattern) => userAgent.includes(pattern))) {
    return "bot";
  }
  try {
    if (sessionStorage.getItem("requestIdPrefix") === "test_") {
      return "synthetic";
    }
  } catch {
    // sessionStorage unavailable: fall through to human
  }
  return "human";
}

gtag("set", "user_properties", { visitor_kind: classifyVisitorKindForGa4() });

// Dynamically load gtag.js (CSP: no inline scripts allowed)
const script = document.createElement("script");
script.async = true;
script.src = "https://www.googletagmanager.com/gtag/js?id=G-X4ZPD99X2K";
document.head.appendChild(script);

// CloudWatch RUM. SpreadsheetsStack overwrites /lib/rum-config.js at deploy time with the
// app monitor id, identity pool and guest role; the committed copy sets no config, so
// initRum() returns on a local server and in the browser tests.
function hasAnalyticsConsent() {
  try {
    return localStorage.getItem("consent.analytics") === "granted";
  } catch (error) {
    console.warn("Failed to read analytics consent from localStorage:", error);
    return false;
  }
}

function initRum() {
  if (window.__RUM_INIT_DONE__) return;
  if (!hasAnalyticsConsent()) return;
  const c = window.__RUM_CONFIG__;
  if (!c || !c.appMonitorId || !c.identityPoolId || !c.guestRoleArn || !c.region) return;

  /* eslint-disable sonarjs/no-parameter-reassignment */
  (function (n, i, v, r, s, config, u, x, z) {
    x = window.AwsRumClient = { q: [], n: n, i: i, v: v, r: r, c: config, u: u };
    window[n] = function (c, p) {
      x.q.push({ c: c, p: p });
    };
    z = document.createElement("script");
    z.async = true;
    z.src = s;
    z.onload = function () {
      window.__RUM_INIT_DONE__ = true;
    };
    z.onerror = function (e) {
      console.warn("Failed to load RUM client:", e);
    };
    document.head.appendChild(z);
  })("cwr", c.appMonitorId, "0.1.0", c.region, "https://client.rum.us-east-1.amazonaws.com/1.25.0/cwr.js", {
    sessionSampleRate: c.sessionSampleRate ?? 1,
    guestRoleArn: c.guestRoleArn,
    identityPoolId: c.identityPoolId,
    endpoint: `https://dataplane.rum.${c.region}.amazonaws.com`,
    telemetries: ["performance", "errors", "http"],
    allowCookies: true,
    enableXRay: true,
  });
  /* eslint-enable sonarjs/no-parameter-reassignment */
}

// The DIYA-GL pages also run under Submit's /accounting/, where mode.js gives the prefix.
const siteRoot = window.DiyaGlMode ? window.DiyaGlMode.prefix : "";
const rumConfigScript = document.createElement("script");
rumConfigScript.async = true;
rumConfigScript.src = `${siteRoot}/lib/rum-config.js`;
rumConfigScript.onload = initRum;
document.head.appendChild(rumConfigScript);

// Acquisition source capture and cross-site link decoration: which campaign, ad or referral
// brought this visitor, and carrying that source into every link this page has into Submit.
// Copied byte-for-byte onto diya-gl.co.uk by scripts/build-diya-gl-bundle.mjs, so the fallback
// source below reads the hostname at runtime rather than being baked in per site.
const ACQUISITION_STORAGE_KEY = "acquisition.source";
const ACQUISITION_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;
const ACQUISITION_PARAM_NAMES = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "ref"];

function readLandingAcquisitionParams() {
  try {
    const searchParams = new URLSearchParams(window.location.search);
    nameAiAnswerSource(searchParams);
    const found = {};
    for (const name of ACQUISITION_PARAM_NAMES) {
      const value = searchParams.get(name);
      if (value) found[name] = value;
    }
    return found;
  } catch (error) {
    console.warn("Failed to read acquisition parameters from the landing URL:", error);
    return {};
  }
}

function readStoredAcquisition() {
  try {
    const raw = localStorage.getItem(ACQUISITION_STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw);
    if (!stored || typeof stored.landedAt !== "number") return null;
    if (Date.now() - stored.landedAt > ACQUISITION_WINDOW_MS) return null;
    return stored;
  } catch (error) {
    console.warn("Failed to read the stored acquisition source:", error);
    return null;
  }
}

function storeAcquisition(params) {
  try {
    localStorage.setItem(ACQUISITION_STORAGE_KEY, JSON.stringify({ ...params, landedAt: Date.now() }));
  } catch (error) {
    console.warn("Failed to store the acquisition source:", error);
  }
}

// Read once, because the page's own history steps can take the parameters off its address.
const landingAcquisitionParams = readLandingAcquisitionParams();

// First touch wins inside the 90-day window: an untagged landing leaves whatever is stored
// alone; a tagged landing, first or later, replaces it and restarts the window.
function captureAcquisitionSource() {
  if (hasAnalyticsConsent() && Object.keys(landingAcquisitionParams).length > 0) {
    storeAcquisition(landingAcquisitionParams);
  }
}

if (hasAnalyticsConsent()) {
  captureAcquisitionSource();
} else {
  // The visitor can accept before leaving the page.
  window.addEventListener("pagehide", captureAcquisitionSource);
}

// This site's own name, appended when a visitor carries no stored source, so cross-site
// traffic between the DIY Accounting properties is attributed rather than reading as direct.
function fallbackAcquisitionSource() {
  let hostname = "";
  try {
    hostname = window.location.hostname || "";
  } catch (error) {
    hostname = "";
  }
  return hostname.includes("diya-gl") ? "diya-gl" : "spreadsheets";
}

function acquisitionParamsForOutboundLink() {
  const stored = readStoredAcquisition();
  if (stored) {
    const { landedAt, ...params } = stored;
    return params;
  }
  if (Object.keys(landingAcquisitionParams).length > 0) return landingAcquisitionParams;
  return { utm_source: fallbackAcquisitionSource(), utm_medium: "referral" };
}

// Appends the stored acquisition source, this landing's or the fallback to a link into Submit, without
// overwriting any parameter the link already carries.
function decorateSubmitLink(anchor) {
  const href = anchor.getAttribute("href");
  if (!href) return;
  let url;
  try {
    url = new URL(href, window.location.href);
  } catch (error) {
    return;
  }
  // A page on Submit's own host links to itself: a source there would overwrite the visit's.
  if (url.hostname !== "submit.diyaccounting.co.uk" || url.hostname === window.location.hostname) return;
  const params = acquisitionParamsForOutboundLink();
  for (const [key, value] of Object.entries(params)) {
    if (!url.searchParams.has(key)) {
      url.searchParams.set(key, value);
    }
  }
  anchor.setAttribute("href", url.toString());
}

function decorateSubmitLinks() {
  try {
    document.querySelectorAll("a[href]").forEach(decorateSubmitLink);
  } catch (error) {
    console.warn("Failed to decorate links into Submit:", error);
  }
}

try {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", decorateSubmitLinks);
  } else {
    decorateSubmitLinks();
  }
} catch (error) {
  console.warn("Failed to wire up Submit link decoration:", error);
}

// A page can add a link after it is ready. These are the events that come before a link opens:
// a click, the middle button, and the menu that opens it in a new tab.
for (const eventName of ["click", "auxclick", "contextmenu"]) {
  document.addEventListener(
    eventName,
    (event) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (anchor) decorateSubmitLink(anchor);
    },
    true,
  );
}
