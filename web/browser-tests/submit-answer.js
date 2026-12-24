// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/submit-answer.js
//
// Submit's /diya-gl-filings.json for a browser test: what its forms take from a DIYA-GL book.

const PATH = "/diya-gl-filings.json";

// Lets a page of diya-gl.co.uk ask a Submit that has a name for a test. The site's own policy names
// the released Submit alone. The test blocks service workers, which would give a second visit the
// page they hold, with its own policy.
export function allowSubmit(page, siteUrl, submitOrigin) {
  return page.route(`${siteUrl}/*.html*`, async (route) => {
    const response = await route.fetch();
    const headers = response.headers();
    const policy = headers["content-security-policy"].replace("connect-src ", `connect-src ${submitOrigin} `);
    await route.fulfill({ response, headers: { ...headers, "content-security-policy": policy } });
  });
}

export function submitAnswers(page, submitOrigin, body, status = 200) {
  return page.route(submitOrigin + PATH, (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

export function submitTakes(page, submitOrigin, kinds, more = {}) {
  return submitAnswers(page, submitOrigin, { formatVersion: 1, kinds, ...more });
}
