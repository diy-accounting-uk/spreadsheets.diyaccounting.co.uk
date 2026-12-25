// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// watch-address.js — the address of a video on DIY Accounting Submit.

/** The permanent address of a video by its id in Submit's list: it opens the current recording. */
export const watchUrl = (id) => `https://submit.diyaccounting.co.uk/watch/${encodeURIComponent(id)}`;
