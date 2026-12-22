// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/submit-session.js
//
// A person signed in to DIY Accounting Submit, for the tests of the DIYA-GL pages under
// /accounting/: the tokens Submit's sign-in leaves in localStorage, which its own scripts and
// the pages' cloud.js read.

export const SUBMIT_USER = { sub: "user-1", email: "reader@example.com", given_name: "Robin" };

/** An unsigned token whose claims a page can read, live for an hour unless told otherwise. */
export function submitToken(claims = {}) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part({ ...SUBMIT_USER, exp: Math.floor(Date.now() / 1000) + 3600, ...claims })}.sig`;
}

/**
 * Signs every page of a context (or one page) in before its scripts run.
 * @param {import("@playwright/test").BrowserContext | import("@playwright/test").Page} target
 * @param {{idToken?: string, accessToken?: string, refreshToken?: string}} [tokens]
 */
export async function signInToSubmit(target, { idToken = submitToken(), accessToken = idToken, refreshToken = "" } = {}) {
  await target.addInitScript(
    (session) => {
      localStorage.setItem("cognitoIdToken", session.idToken);
      localStorage.setItem("cognitoAccessToken", session.accessToken);
      if (session.refreshToken) localStorage.setItem("cognitoRefreshToken", session.refreshToken);
      localStorage.setItem("userInfo", JSON.stringify(session.user));
    },
    { idToken, accessToken, refreshToken, user: SUBMIT_USER },
  );
}
