#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/stripe-spreadsheets-setup.js
//
// Idempotent Stripe setup for spreadsheets donation Payment Links.
// Creates a "Spreadsheet Donation" product, preset prices (£12, £24, £45),
// and Payment Links including one with custom_amount enabled (pence-level
// input, opening at £24 with a £5 minimum).
//
// Usage: STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-spreadsheets-setup.js

import Stripe from "stripe";
import { readFileSync, writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
if (!STRIPE_SECRET_KEY) {
  console.error("STRIPE_SECRET_KEY environment variable is required");
  process.exit(1);
}

const stripe = new Stripe(STRIPE_SECRET_KEY);

const RETURN_URL = "https://spreadsheets.diyaccounting.co.uk/download.html?stripe=success";
const METADATA_KEY = "spreadsheetDonation";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DONATE_LINKS_TOML_PATH = resolve(__dirname, "..", "web", "spreadsheets.diyaccounting.co.uk", "donate-links.toml");

// Rewrites only the named [section]'s key = "value" lines in donate-links.toml,
// leaving every other section, comment and blank line untouched -- and drops
// the "# PLACEHOLDER" guidance comment, and the comment lines that continue it,
// from that section now that it is filled.
function writeDonateLinksSection(section, values) {
  const text = readFileSync(DONATE_LINKS_TOML_PATH, "utf8");
  const headerMatch = text.match(new RegExp(`(^|\\n)\\[${section}\\][^\\n]*\\n`));
  if (!headerMatch) {
    throw new Error(`donate-links.toml has no [${section}] section`);
  }
  const sectionStart = headerMatch.index + headerMatch[0].length;
  const rest = text.slice(sectionStart);
  const nextHeader = rest.match(/\n\[/);
  const sectionEnd = nextHeader ? sectionStart + nextHeader.index + 1 : text.length;

  let body = text.slice(sectionStart, sectionEnd);
  for (const [key, url] of Object.entries(values)) {
    const line = `${key} = "${url}"`;
    const keyRe = new RegExp(`^${key}\\s*=.*$`, "m");
    body = keyRe.test(body) ? body.replace(keyRe, line) : body + `${line}\n`;
  }
  const kept = [];
  let inPlaceholderComment = false;
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("# PLACEHOLDER")) inPlaceholderComment = true;
    else if (!trimmed.startsWith("#")) inPlaceholderComment = false;
    if (!inPlaceholderComment) kept.push(line);
  }
  body = kept.join("\n").replace(/\n{3,}/g, "\n\n");

  writeFileSync(DONATE_LINKS_TOML_PATH, text.slice(0, sectionStart) + body + text.slice(sectionEnd), "utf8");
}

async function findOrCreateProduct() {
  const products = await stripe.products.search({
    query: `metadata["${METADATA_KEY}"]:"true"`,
  });

  if (products.data.length > 0) {
    console.log("Product already exists:", products.data[0].id);
    return products.data[0];
  }

  const product = await stripe.products.create({
    name: "Spreadsheet Donation",
    description: "Voluntary donation to support DIY Accounting free spreadsheets",
    metadata: { [METADATA_KEY]: "true" },
  });
  console.log("Created product:", product.id);
  return product;
}

async function findOrCreatePrice(productId, amountPence, label) {
  const prices = await stripe.prices.list({
    product: productId,
    active: true,
    type: "one_time",
  });

  const existing = prices.data.find((p) => p.unit_amount === amountPence && p.currency === "gbp");
  if (existing) {
    console.log(`Price ${label} already exists:`, existing.id);
    return existing;
  }

  const price = await stripe.prices.create({
    product: productId,
    unit_amount: amountPence,
    currency: "gbp",
    metadata: { [METADATA_KEY]: "true", label },
  });
  console.log(`Created price ${label}:`, price.id);
  return price;
}

// The Any amount price opens at the preset and refuses less than the minimum.
const CUSTOM_PRESET_PENCE = 2400;
const CUSTOM_MINIMUM_PENCE = 500;

async function findOrCreateCustomPrice(productId) {
  const prices = await stripe.prices.list({
    product: productId,
    active: true,
    type: "one_time",
  });

  // An earlier Any amount price with another preset or minimum stays active
  // for the link that already uses it, so match on both.
  const existing = prices.data.find(
    (p) =>
      p.custom_unit_amount &&
      p.custom_unit_amount.enabled &&
      p.custom_unit_amount.preset === CUSTOM_PRESET_PENCE &&
      p.custom_unit_amount.minimum === CUSTOM_MINIMUM_PENCE &&
      p.currency === "gbp",
  );
  if (existing) {
    console.log("Custom-amount price already exists:", existing.id);
    return existing;
  }

  const price = await stripe.prices.create({
    product: productId,
    currency: "gbp",
    custom_unit_amount: {
      enabled: true,
      minimum: CUSTOM_MINIMUM_PENCE,
      preset: CUSTOM_PRESET_PENCE,
    },
    metadata: { [METADATA_KEY]: "true", label: "custom-24" },
  });
  console.log("Created custom-amount price:", price.id);
  return price;
}

async function findOrCreatePaymentLink(priceId, label) {
  // List existing payment links and check metadata
  const links = await stripe.paymentLinks.list({ active: true, limit: 100 });
  const existing = links.data.find((l) => l.metadata && l.metadata[METADATA_KEY] === "true" && l.metadata.label === label);
  if (existing) {
    console.log(`Payment Link (${label}) already exists:`, existing.url);
    return existing;
  }

  const link = await stripe.paymentLinks.create({
    line_items: [{ price: priceId, quantity: 1 }],
    after_completion: {
      type: "redirect",
      redirect: { url: RETURN_URL },
    },
    metadata: { [METADATA_KEY]: "true", label },
  });
  console.log(`Created Payment Link (${label}):`, link.url);
  return link;
}

async function main() {
  console.log("Setting up Stripe resources for spreadsheets donations...\n");

  const product = await findOrCreateProduct();

  // Preset fixed prices
  const price12 = await findOrCreatePrice(product.id, 1200, "£12");
  const price24 = await findOrCreatePrice(product.id, 2400, "£24");
  const price45 = await findOrCreatePrice(product.id, 4500, "£45");

  // Custom amount price (allows pence-level input)
  const priceCustom = await findOrCreateCustomPrice(product.id);

  // Payment Links
  const link12 = await findOrCreatePaymentLink(price12.id, "£12");
  const link24 = await findOrCreatePaymentLink(price24.id, "£24");
  const link45 = await findOrCreatePaymentLink(price45.id, "£45");
  // A new label, so the link made for the earlier Any amount price is not reused.
  const linkCustom = await findOrCreatePaymentLink(priceCustom.id, "custom-24");

  const mode = STRIPE_SECRET_KEY.startsWith("sk_live_") ? "LIVE" : "TEST";
  const section = mode === "LIVE" ? "prod" : "ci";
  console.log(`\n=== Stripe Spreadsheets Donation Setup Complete (${mode} mode) ===`);
  console.log("Product ID:", product.id);
  console.log("\nPayment Links:");
  console.log(`  £12:        ${link12.url}`);
  console.log(`  £24:        ${link24.url}`);
  console.log(`  £45:        ${link45.url}`);
  console.log(`  Any amount: ${linkCustom.url}`);

  writeDonateLinksSection(section, {
    amount12: link12.url,
    amount24: link24.url,
    amount45: link45.url,
    custom: linkCustom.url,
  });
  console.log(`\nWrote donate-links.toml [${section}]. Commit web/spreadsheets.diyaccounting.co.uk/donate-links.toml.`);
}

main().catch((err) => {
  console.error("Setup failed:", err.message);
  process.exit(1);
});
