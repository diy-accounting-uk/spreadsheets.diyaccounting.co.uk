// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// A small copy of DIY Accounting Submit's /submit.js for the browser tests: the module that puts
// ensureSession on window. It resolves the access token, renews it through Submit's own token
// route when it is forced or expired, and resolves null when no one is signed in.

function expired(jwt) {
  try {
    const claims = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return Boolean(claims.exp) && claims.exp * 1000 < Date.now();
  } catch {
    return false;
  }
}

async function ensureSession({ force = false } = {}) {
  const accessToken = localStorage.getItem("cognitoAccessToken");
  const refreshToken = localStorage.getItem("cognitoRefreshToken");
  if (!accessToken) return null;
  const usable = () => (expired(accessToken) || expired(localStorage.getItem("cognitoIdToken")) ? null : accessToken);
  if (!force && usable()) return accessToken;
  if (!refreshToken) return force ? null : usable();
  const response = await fetch("/api/v1/cognito/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  if (!response.ok) {
    localStorage.removeItem("cognitoRefreshToken");
    return force ? null : usable();
  }
  const renewed = await response.json();
  localStorage.setItem("cognitoAccessToken", renewed.accessToken);
  localStorage.setItem("cognitoIdToken", renewed.idToken);
  return renewed.accessToken;
}

window.ensureSession = ensureSession;
