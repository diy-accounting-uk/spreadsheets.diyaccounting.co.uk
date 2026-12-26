// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-filing-view.browser.test.js
//
// The filing view: a link from an assistant's chat opens one VAT return of a DIYA-GL book on
// diya-gl.co.uk, with the lines behind each box and the button that opens Submit's VAT form filled
// in, in the same tab. A link whose book does not open shows a panel that says why and what to do.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { startStaticServer } from "./serve.js";
import { submitTakes } from "./submit-answer.js";
import { BOOK_ID, BOXES, bookDocument, chatLink, deflated, ownBook, savedLink } from "./filing-view-links.js";
import { buildNewBook, deriveVatReturn, writeBookJson } from "../../app/lib/diya-gl-engine.js";
import { loadDiyaGlData } from "../../app/lib/diya-gl-loader.js";

const SUBMIT = "https://submit.test.invalid";
const ALL_WIDTHS = [1440, 1280, 390, 320];
const shotsDir = path.join(process.cwd(), "target", "filing-view");
fs.mkdirSync(shotsDir, { recursive: true });

// A second visit would take the page from the service worker, past the policy that the test sets.
test.use({ serviceWorkers: "block" });

let bookServer;
let bookOrigin;
let site;
let headersDir;
let served; // what the book's sealed address answers: { status, body }

test.beforeAll(async () => {
  bookServer = http.createServer((req, res) => {
    res.setHeader("access-control-allow-origin", "*");
    if (served.status === "none") req.socket.destroy();
    else res.writeHead(served.status, { "content-type": "application/json" }).end(served.body || "");
  });
  await new Promise((resolve) => bookServer.listen(0, "127.0.0.1", resolve));
  bookOrigin = `http://127.0.0.1:${bookServer.address().port}`;
  // The site's own policy names the released Submit alone.
  const headers = JSON.parse(fs.readFileSync(path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"), "utf8"));
  headers.contentSecurityPolicy = headers.contentSecurityPolicy.replace("connect-src ", `connect-src ${bookOrigin} ${SUBMIT} `);
  headersDir = fs.mkdtempSync(path.join(os.tmpdir(), "diya-gl-headers-"));
  fs.writeFileSync(path.join(headersDir, "headers.json"), JSON.stringify(headers));
  site = await startStaticServer(path.join(process.cwd(), "web/diya-gl.co.uk/public"), path.join(headersDir, "headers.json"));
});

test.afterAll(async () => {
  await site.close();
  await new Promise((resolve) => bookServer.close(resolve));
  fs.rmSync(headersDir, { recursive: true, force: true });
});

let problems;
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((origin) => {
    if (!location.protocol.startsWith("http")) return;
    localStorage.setItem("consent.analytics", "declined");
    window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin;
  }, SUBMIT);
  await page.route(`${SUBMIT}/hmrc/**`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Submit your VAT return</title>" }),
  );
  await submitTakes(page, SUBMIT, ["vat"], { handoffMaxCharacters: 1_000_000 });
});

test.afterEach(() => {
  expect(problems).toEqual([]);
});

const view = (page) => page.locator("#view-root .filing-view");
const fileButton = (page, name = "File with DIY Accounting Submit") =>
  view(page).getByRole("button", { name }).filter({ visible: true }).first();
const box = (page, name) => page.locator(`[data-filing-box="${name}"]`);
const failure = (page, name) => page.locator(".link-failure").filter({ has: page.getByRole("heading", { name, level: 2 }) });

async function open(page, address) {
  await page.goto("about:blank");
  await page.goto(address, { waitUntil: "domcontentloaded" });
}

async function openAtChat(page, product = "ltd", own = ownBook(product), options) {
  await open(page, chatLink(site.baseUrl, product, own, options));
  await expect(page.locator(".filing-view-boxes, .filing-view-note, .vat-gap").first()).toBeVisible({ timeout: 30_000 });
}

// Each state at each width and in both schemes: readable, inside the window, and photographed.
async function looksRight(page, name, { widths = ALL_WIDTHS } = {}) {
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(spill, `${name} at ${width}, ${colorScheme}`).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(
        violations.map((one) => `${one.id}: ${one.nodes[0].html}`),
        `${name} at ${width}, ${colorScheme}`,
      ).toEqual([]);
      await page.screenshot({ path: path.join(shotsDir, `${name}-${width}-${colorScheme}.png`), fullPage: true });
    }
  }
}

const pounds = (text) => Number(text.replace(/[£,]/g, ""));

for (const product of ["ltd", "se"]) {
  test(`${product}: the nine boxes are the engine's, and the lines under a box come to its figure`, async ({ page }) => {
    test.setTimeout(240_000);
    const own = ownBook(product);
    const { boxes } = await deriveVatReturn(own.book, own.lines, { periodEnd: "2025-06-30" });
    await openAtChat(page, product, own);
    await expect(view(page).getByRole("heading", { level: 2 })).toHaveText("Check your VAT return");
    await expect(view(page).locator(".filing-view-who")).toHaveText(
      `${own.book.entityInformation.organizationIdentifier}, 1 April to 30 June 2025`,
    );
    await expect(view(page).locator(".filing-view-amount")).toHaveText("£1,821.00 to pay to HMRC");
    await expect(view(page)).toContainText("From the DIYA-GL book in your chat (one business's sales, purchases and bank lines).");
    await expect(view(page)).toContainText("It is not in your account. It is kept in this browser, which can delete it.");
    await expect(view(page)).toContainText(
      "Next, DIY Accounting Submit opens to send this return to HMRC. You check it once more there. Nothing has been sent.",
    );
    await expect(view(page)).toContainText(
      "To file, you sign in to Submit and need a bundle that files VAT returns: Resident VAT, £9.99 a year or £0.99 a month, or the free day pass.",
    );
    for (const [name, figure] of Object.entries(boxes)) {
      expect(pounds(await box(page, name).locator(".filing-view-box-amount").innerText()), name).toBe(figure);
    }

    // The view takes no typing.
    await expect(view(page).locator("input, select, textarea, [contenteditable]")).toHaveCount(0);
    await looksRight(page, `${product}-chat`);

    for (const name of ["box1", "box4", "box6", "box7"]) {
      const lines = box(page, name).getByRole("button");
      await expect(lines).toHaveAttribute("aria-expanded", "false");
      const words = await lines.innerText();
      await lines.click();
      await expect(lines).toHaveText("Hide the lines");
      const amounts = await box(page, name).locator("tbody td.num").allInnerTexts();
      expect(words).toBe(`See the ${amounts.length} lines`);
      const sum = amounts.reduce((total, amount) => total + Math.round(pounds(amount) * 100), 0) / 100;
      expect(Math.round(name > "box5" ? sum : sum * 100), name).toBe(Math.round(name > "box5" ? boxes[name] : boxes[name] * 100));
      expect(pounds(await box(page, name).locator("tfoot td").innerText())).toBe(sum);
    }
    await looksRight(page, `${product}-lines`);
    // On the narrowest phone a description still breaks between its words.
    const broken = await box(page, "box1")
      .locator("tbody td:nth-child(2)")
      .evaluateAll((cells) =>
        cells.flatMap((cell) =>
          [...cell.textContent.matchAll(/\S+/g)]
            .filter((word) => {
              const range = document.createRange();
              range.setStart(cell.firstChild, word.index);
              range.setEnd(cell.firstChild, word.index + word[0].length);
              return range.getClientRects().length > 1;
            })
            .map((word) => word[0]),
        ),
      );
    expect(broken).toEqual([]);
    const [table, card] = await Promise.all([
      box(page, "box1").locator("table").boundingBox(),
      page.locator(".filing-view-boxes").boundingBox(),
    ]);
    expect(table.x + table.width, "the lines stay inside their card").toBeLessThanOrEqual(card.x + card.width);
    await box(page, "box1").getByRole("button").click();
    await expect(box(page, "box1").locator("table")).toBeHidden();
    await expect(box(page, "box3").getByRole("button")).toHaveCount(0);
  });
}

// A book over the 32,768 characters of a Submit that states no cap.
const longBook = () =>
  ownBook("ltd", ({ book, lines }) => ({
    book,
    lines: lines.concat(
      Array.from({ length: 900 }, (_, n) => ({
        ...lines.find((line) => line.sourceJournalID === "sales"),
        entryNumber: `LONG-${n}`,
        postingDate: "2025-08-12",
        detailComment: `Customer ${((n + 1) * 7919) % 99991} ${((n + 7) * 104729) % 1299709}`,
      })),
    ),
  }));

test("File opens Submit's form in this tab with the figures and the whole book, and Back returns to the figures", async ({ page }) => {
  const own = longBook();
  await openAtChat(page, "ltd", own);
  await fileButton(page).click();
  await page.waitForURL(`${SUBMIT}/**`);
  const url = new URL(page.url());
  expect(url.pathname + url.search).toBe("/hmrc/vat/submitVat.html?utm_source=diya-gl&utm_medium=filing-view&utm_campaign=claude");
  const data = url.hash.slice("#books=".length);
  expect(data.length).toBeGreaterThan(32_768);
  const sent = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
  const { bookDeflated, ...head } = sent;
  expect(head).toEqual({
    kind: "vat",
    sourceFileName: "BrickWork Pro Ltd DIYA-GL book",
    packageVersion: expect.any(String),
    period: { periodStart: "2025-04-01", periodEnd: "2025-06-30" },
    figures: {
      vatDueSales: 5610,
      vatDueAcquisitions: 0,
      vatReclaimedCurrPeriod: 3789,
      totalValueSalesExVAT: 28050,
      totalValuePurchasesExVAT: 18945,
      totalValueGoodsSuppliedExVAT: 0,
      totalAcquisitionsExVAT: 0,
    },
    bookId: BOOK_ID,
    product: "ltd",
  });
  expect(JSON.parse(zlib.inflateRawSync(Buffer.from(bookDeflated, "base64url")).toString("utf8")).lines).toHaveLength(own.lines.length);

  await page.goBack();
  await expect(fileButton(page)).toBeEnabled({ timeout: 30_000 });
  await expect(view(page)).toContainText("From the DIYA-GL book in your chat");
});

test("with no answer from Submit the figures go and the longer book stays", async ({ page }) => {
  await page.unroute(`${SUBMIT}/diya-gl-filings.json`);
  await page.route(`${SUBMIT}/diya-gl-filings.json`, (route) => route.abort());
  await openAtChat(page, "ltd", longBook());
  await fileButton(page).click();
  await page.waitForURL(`${SUBMIT}/**`);
  const sent = JSON.parse(Buffer.from(new URL(page.url()).hash.slice("#books=".length), "base64url").toString("utf8"));
  expect(sent).not.toHaveProperty("bookDeflated");
  expect(sent.bookId).toBe(BOOK_ID);
});

test("a saved book opens by its sealed address, is kept under its id, and a reload fetches nothing", async ({ page }) => {
  test.setTimeout(120_000);
  served = { status: 200, body: JSON.stringify(bookDocument(ownBook("ltd"))) };
  await open(page, savedLink(site.baseUrl, "ltd", `${bookOrigin}/api/v1/book-links/sealed`));
  await expect(fileButton(page)).toBeVisible({ timeout: 30_000 });
  await expect(view(page)).toContainText(
    "From the DIYA-GL book in your account (one business's sales, purchases and bank lines), as it was when the assistant made the link.",
  );
  await expect(view(page)).toContainText("It is saved in your account. A change made here is not in your account.");
  await expect(view(page).getByRole("button", { name: "Download the DIYA-GL book" })).toHaveCount(0);
  const kept = `${site.baseUrl}/ltd.html?open=${BOOK_ID}&view=file-vat&to=2025-06-30`;
  await expect(page).toHaveURL(kept);
  await looksRight(page, "saved");

  served = { status: 404 };
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(fileButton(page)).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(kept);
  await expect(view(page)).toContainText("as it was when the assistant made the link.");
  await expect(view(page)).toContainText("Opened inside the Claude or ChatGPT app?");
});

const inBoxes = (changes) => BOXES.map((figure, n) => changes[n + 1] ?? figure);

test("another figure in one box of the chat names the box and keeps the File button off, also after a reload", async ({ page }) => {
  test.setTimeout(120_000);
  await openAtChat(page, "ltd", ownBook("ltd"), { boxes: inBoxes({ 5: 1800 }) });
  const words =
    "Your chat showed £1,800.00 in box 5. This page works out £1,821.00 from the same DIYA-GL book. Ask the assistant for the VAT return again before you file.";
  await expect(view(page)).toContainText(words);
  await expect(fileButton(page)).toBeDisabled();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(view(page)).toContainText(words, { timeout: 30_000 });
  await expect(fileButton(page)).toBeDisabled();

  // Every box counts, and pence in a box of whole pounds do not hide.
  for (let box = 1; box <= 9; box++) {
    await openAtChat(page, "ltd", ownBook("ltd"), { boxes: inBoxes({ [box]: BOXES[box - 1] + 0.4 }) });
    await expect(view(page)).toContainText(`in box ${box}. This page works out`);
    await expect(fileButton(page)).toBeDisabled();
  }
  await expect(view(page)).toContainText("Your chat showed £0.40 in box 9. This page works out £0 from");
});

test("other figures in several boxes stand in a list, the chat's beside the book's", async ({ page }) => {
  test.setTimeout(120_000);
  await openAtChat(page, "ltd", ownBook("ltd"), { boxes: inBoxes({ 1: 5600, 3: 5600, 5: 1811 }) });
  const why = view(page).locator("#filing-view-why-not");
  await expect(why).toContainText("Your chat showed other figures in 3 boxes than this page works out from the same DIYA-GL book.");
  await expect(why.getByRole("listitem")).toHaveText([
    "Box 1: £5,600.00 in your chat, £5,610.00 here",
    "Box 3: £5,600.00 in your chat, £5,610.00 here",
    "Box 5: £1,811.00 in your chat, £1,821.00 here",
  ]);
  await expect(fileButton(page)).toBeDisabled();
  await looksRight(page, "differs");
});

test("commas that an app changed to %2C read the same, and figures that do not read say that the link is not complete", async ({
  page,
}) => {
  const link = chatLink(site.baseUrl, "ltd", ownBook("ltd"));
  const [address, fragment] = link.split("#");
  await open(page, `${address}#${fragment.replaceAll(",", "%2C")}`);
  await expect(fileButton(page)).toBeEnabled({ timeout: 30_000 });
  for (const boxes of ["5610.00,0.00,5610.00", "", "a,b,c,d,e,f,g,h,i"]) {
    await open(page, link.replace(/boxes=[^&]*/, `boxes=${boxes}`));
    await expect(failure(page, "This link is not complete")).toBeVisible({ timeout: 30_000 });
  }
});

test("a sample cannot be filed with HMRC, and opens the form for a test account with its mark", async ({ page }) => {
  test.setTimeout(120_000);
  const sample = { scenario: "marlow-joinery", asOf: "2025-06-30" };
  await openAtChat(
    page,
    "ltd",
    ownBook("ltd", ({ book, lines }) => ({ book: { ...book, "diya-gl:sample": sample }, lines })),
  );
  await expect(view(page)).toContainText(
    "This is a sample. It cannot be filed with HMRC. A test account can send it to HMRC's test service.",
  );
  await expect(fileButton(page)).toHaveCount(0);
  await looksRight(page, "sample");
  await fileButton(page, "Open the form with a test account").click();
  await page.waitForURL(`${SUBMIT}/**`);
  const sent = JSON.parse(Buffer.from(new URL(page.url()).hash.slice("#books=".length), "base64url").toString("utf8"));
  expect(sent["diya-gl:sample"]).toEqual(sample);
});

test("a reclaim and a nil return say so", async ({ page }) => {
  test.setTimeout(240_000);
  const reclaim = ownBook("ltd", ({ book, lines }) => ({
    book,
    lines: lines.map((line) =>
      line.sourceJournalID === "sales" && line.postingDate < "2025-07-01" ? { ...line, amount: line.amount / 10 } : line,
    ),
  }));
  const { boxes } = await deriveVatReturn(reclaim.book, reclaim.lines, { periodEnd: "2025-06-30" });
  expect(boxes.box5).toBeLessThan(0);
  await openAtChat(page, "ltd", reclaim, { boxes: Object.values(boxes) });
  await expect(view(page).locator(".filing-view-amount")).toHaveText(/^£[\d,]+\.\d\d to reclaim from HMRC$/);
  // The chat states a reclaim with its sign, as the engine does.
  await expect(fileButton(page)).toBeEnabled();
  await expect(view(page)).not.toContainText("Your chat showed");
  await looksRight(page, "reclaim");

  await openAtChat(page, "ltd", reclaim, { boxes: Object.values({ ...boxes, box5: Math.abs(boxes.box5) }) });
  await expect(view(page)).toContainText("Your chat showed");
  await expect(fileButton(page)).toBeDisabled();

  await openAtChat(page, "ltd", ownBook("ltd"), { to: "2026-06-30", boxes: BOXES.map(() => 0) });
  await answer(page, "No. Fill the boxes from this book.").click();
  await expect(view(page).locator(".filing-view-amount")).toHaveText("Nothing to pay or reclaim");
  await looksRight(page, "nil");
});

// ============================== a period that the book does not cover whole ==============================

const answer = (page, name) => page.getByRole("button", { name, exact: true });
const NO = "No. Fill the boxes from this book.";
const ELSEWHERE = "Yes, and it is in another DIYA-GL book or spreadsheet.";
const UNRECORDED = "Yes, and it is not recorded yet.";
const TO_APRIL = [3960, 0, 3960, 2106, 1854, 19800, 10530, 0, 0];
const SAID_NOTHING = "You said that the business sold and bought nothing from 1 to 30 April 2026.";

async function fileAndRead(page) {
  await fileButton(page).click();
  await page.waitForURL(`${SUBMIT}/hmrc/**`);
  return JSON.parse(Buffer.from(new URL(page.url()).hash.replace("#books=", ""), "base64url").toString("utf8"));
}

for (const product of ["ltd", "se"]) {
  test(`${product}: a return that runs past the year asks what was sold and bought before its boxes show`, async ({ page }) => {
    test.setTimeout(240_000);
    await openAtChat(page, product, ownBook(product), { to: "2026-04-30", boxes: TO_APRIL });
    const question = page.getByRole("group", { name: "Did the business sell or buy anything from 1 to 30 April 2026?" });
    await expect(question).toHaveAccessibleDescription(
      "This VAT period runs to 30 April 2026, and this DIYA-GL book ends on 31 March 2026. It holds nothing for 1 to 30 April 2026.",
    );
    await expect(page.locator("[data-filing-box]")).toHaveCount(0);
    await expect(page.locator("[data-filing-file]")).toHaveCount(0);
    await looksRight(page, `gap-question-${product}`);

    await answer(page, UNRECORDED).click();
    await expect(question.getByRole("status")).toHaveText("Record those days first, then load your records again.");
    await expect(page.locator("[data-filing-file]")).toHaveCount(0);

    await answer(page, NO).click();
    await expect(page.locator("#filing-view-said")).toBeFocused();
    await expect(page.locator("#filing-view-said")).toHaveText(SAID_NOTHING);
    await expect(view(page).locator(".filing-view-amount")).toHaveText("£1,854.00 to pay to HMRC");
    await expect(fileButton(page)).toHaveAccessibleDescription(SAID_NOTHING);
    await looksRight(page, `gap-answered-${product}`);

    await answer(page, "Change that answer").click();
    await expect(page.locator(".vat-gap-question")).toBeFocused();
    await expect(page.locator("[data-filing-file]")).toHaveCount(0);
    await answer(page, NO).click();
    const sent = await fileAndRead(page);
    expect(sent.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 0, confirmed: true }]);
    expect(sent.figures).toMatchObject({ vatDueSales: 3960, totalValueSalesExVAT: 19800 });
  });
}

test("a return that starts before the year names the days before it", async ({ page }) => {
  const own = ownBook("ltd");
  const { boxes } = await deriveVatReturn(own.book, own.lines, { periodEnd: "2025-05-31" });
  await openAtChat(page, "ltd", own, { to: "2025-05-31", boxes: Object.values(boxes) });
  await expect(page.locator(".vat-gap")).toContainText(
    "This VAT period starts on 1 March 2025, and this DIYA-GL book starts on 1 April 2025. It holds nothing for 1 to 31 March 2025.",
  );
  await expect(page.locator(".vat-gap-question")).toHaveText("Did the business sell or buy anything from 1 to 31 March 2025?");
});

test("a book that has lines for the days says how many, and asks whether they are all", async ({ page }) => {
  const own = loadDiyaGlData(path.join(process.cwd(), "examples/precision-code-ltd/full"));
  delete own.book["diya-gl:sample"];
  const { boxes } = await deriveVatReturn(own.book, own.lines, { periodEnd: "2026-04-30" });
  await openAtChat(page, "ltd", own, { to: "2026-04-30", boxes: Object.values(boxes) });
  await expect(page.locator(".vat-gap")).toContainText("It holds 2 lines for 1 to 30 April 2026.");
  await expect(page.locator(".vat-gap-question")).toHaveText(
    "Are those lines everything that the business sold and bought from 1 to 30 April 2026?",
  );
  await answer(page, "Yes. Fill the boxes from this book.").click();
  await expect(page.locator("#filing-view-said")).toHaveText(
    "You said that this book has everything that the business sold and bought from 1 to 30 April 2026.",
  );
  expect((await fileAndRead(page)).notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 2, confirmed: true }]);
});

function nextYear(product, { yearEnd = "2027-03-31", vatNumber } = {}) {
  const book = buildNewBook({ product, businessName: "Next year", yearEnd, vatRegistered: true });
  if (vatNumber) book.entityInformation["diya-gl:vatNumber"] = vatNumber;
  const line = (entryNumber, sourceJournalID, postingDate, accountMainID, amount) => ({
    entryNumber,
    sourceJournalID,
    postingDate,
    accountMainID,
    amount,
    documentType: "invoice",
    detailComment: "April trade",
    taxCode: "S",
    taxRate: 0.2,
  });
  const lines = [
    line("T-1", "sales", "2026-04-10", "sales-product-a", 1200),
    line("T-2", "purchases", "2026-04-11", "stock-and-materials", 60),
  ];
  lines.push(line("T-3", "sales", "2026-05-10", "sales-product-a", 2400));
  return { name: "next-year.json", mimeType: "application/json", buffer: Buffer.from(writeBookJson(book, lines)) };
}

test("the days in another book are added to the boxes, and a file that does not have them says so", async ({ page }) => {
  test.setTimeout(240_000);
  const own = ownBook("ltd", ({ book, lines }) => ({
    book: { ...book, entityInformation: { ...book.entityInformation, "diya-gl:vatNumber": "123456789" } },
    lines,
  }));
  await openAtChat(page, "ltd", own, { to: "2026-04-30", boxes: TO_APRIL });
  await answer(page, ELSEWHERE).click();
  await expect(answer(page, "Choose that file")).toBeFocused();
  const choose = async (file) => {
    const chooser = page.waitForEvent("filechooser");
    await answer(page, "Choose that file").click();
    await (await chooser).setFiles(file);
  };
  const said = page.locator(".vat-gap").getByRole("status");
  await choose(nextYear("ltd", { yearEnd: "2028-03-31" }));
  await expect(said).toHaveText(
    "That file runs from 1 April 2027 to 31 March 2028, so it does not cover 1 to 30 April 2026. Choose another file.",
  );
  await choose(nextYear("ltd", { vatNumber: "987654321" }));
  await expect(said).toContainText("another VAT registration number");
  await looksRight(page, "gap-other-file", { widths: [1440, 390] });

  await choose(nextYear("ltd"));
  await expect(page.locator("#filing-view-said")).toHaveText(
    "The boxes hold this DIYA-GL book and the 2 lines of next-year.json from 1 to 30 April 2026.",
  );
  await expect(box(page, "box1").locator(".filing-view-box-amount")).toHaveText("£4,160.00");
  await expect(view(page)).not.toContainText("Your chat showed");
  await box(page, "box1").getByRole("button").click();
  await expect(box(page, "box1").locator("tbody tr").last()).toContainText("April trade");
  await expect(box(page, "box1").locator("tfoot")).toContainText("£4,160.00");
  const sent = await fileAndRead(page);
  expect(sent.figures).toMatchObject({ vatDueSales: 4160, vatReclaimedCurrPeriod: 2116, totalValueSalesExVAT: 20800 });
  expect(sent.figures.totalValuePurchasesExVAT).toBe(10580);
  expect(sent.notCovered).toEqual([{ from: "2026-04-01", to: "2026-04-30", lines: 0, confirmed: true, linesFromAnotherBook: 2 }]);
  expect(sent.hmrcExact.totalValueSalesExVAT).toBeCloseTo(20800, 2);
  expect(sent.hmrcExact.totalValuePurchasesExVAT).toBeCloseTo(10580, 2);
});

for (const product of ["ltd", "se"]) {
  test(`${product}: the days in another year's spreadsheet package are added to the boxes`, async ({ page }) => {
    test.setTimeout(240_000);
    const next = JSON.parse(nextYear(product).buffer.toString("utf8"));
    await open(page, `${site.baseUrl}/${product}.html#book=${deflated({ bookId: BOOK_ID.replace("3f8e", "4a1b"), product, book: next })}`);
    await expect(page.locator("#app-title")).toContainText("Next year", { timeout: 30_000 });
    const bytes = await page.evaluate(async () => Array.from((await window.DiyaGlPage.buildArtifact("package")).bytes));

    await openAtChat(page, product, ownBook(product), { to: "2026-04-30", boxes: TO_APRIL });
    await answer(page, ELSEWHERE).click();
    const chooser = page.waitForEvent("filechooser");
    await answer(page, "Choose that file").click();
    await (await chooser).setFiles({ name: "next-year.zip", mimeType: "application/zip", buffer: Buffer.from(bytes) });
    await expect(page.locator("#filing-view-said")).toContainText("the 2 lines of next-year.zip from 1 to 30 April 2026", {
      timeout: 60_000,
    });
    await expect(box(page, "box1").locator(".filing-view-box-amount")).toHaveText("£4,160.00");
    await expect(box(page, "box4").locator(".filing-view-box-amount")).toHaveText("£2,116.00");
    await expect(view(page).locator(".filing-view-who")).toContainText(ownBook(product).book.entityInformation.organizationIdentifier);
  });
}

test("the lines in no box are named with their amounts, and the ones of the days in question beside the question", async ({ page }) => {
  test.setTimeout(240_000);
  const own = ownBook("ltd", ({ book, lines }) => {
    const like = lines.find((line) => line.sourceJournalID === "purchases");
    const added = (entryNumber, postingDate, amount, more) => ({
      ...like,
      entryNumber,
      postingDate,
      amount,
      detailComment: entryNumber,
      ...more,
    });
    return {
      book,
      lines: [
        ...lines,
        added("Wages in advance", "2026-02-12", 250, { accountMainID: "trade-creditors", taxCode: "NA", taxRate: 0 }),
        added("April timber", "2026-04-10", 600),
      ],
    };
  });
  const { leftOut, boxes } = await deriveVatReturn(own.book, own.lines, { periodEnd: "2026-04-30" });
  expect(leftOut.map((line) => line.counterparty)).toContain("April timber");
  await openAtChat(page, "ltd", own, { to: "2026-04-30", boxes: Object.values(boxes) });
  await expect(page.locator(".vat-gap .vat-left-out")).toContainText("This line is in no box:");
  await expect(page.locator(".vat-gap .vat-left-out li")).toContainText(["April timber"]);
  await looksRight(page, "left-out-question", { widths: [1440, 390] });
  await answer(page, NO).click();
  const named = page.locator(".filing-view-figures .vat-left-out li");
  await expect(named).toHaveCount(leftOut.length);
  await expect(named.filter({ hasText: "April timber" })).toContainText("£600.00");
  await expect(named.filter({ hasText: "April timber" })).toContainText("Its date is outside the book's year");
  await looksRight(page, "left-out");
});

test("a return inside the year asks nothing, and its hand-off says nothing of it", async ({ page }) => {
  await openAtChat(page);
  await expect(page.locator(".vat-gap, #filing-view-said")).toHaveCount(0);
  const sent = await fileAndRead(page);
  expect(sent).not.toHaveProperty("notCovered");
  expect(sent).not.toHaveProperty("hmrcExact");
});

test("a period that the book has no return for says why, and the book still opens", async ({ page }) => {
  test.setTimeout(120_000);
  await openAtChat(page, "ltd", ownBook("ltd"), { to: "2030-06-30" });
  await expect(view(page)).toContainText("This DIYA-GL book has no VAT period that ends on 30 June 2030.");
  await expect(fileButton(page)).toHaveCount(0);
  await looksRight(page, "no-return");
  await page.setViewportSize({ width: 1440, height: 900 });
  await view(page).getByRole("button", { name: "Open the DIYA-GL book" }).click();
  await expect(page.locator(".year-table-scroll")).toBeVisible();
});

// A business that registered on 20 April 2025, whose first return HMRC asks for to the end of July.
const FIRST_PERIOD = { from: "2025-04-20", to: "2025-07-31" };
const figuresOf = (vat) => Array.from({ length: 9 }, (_, n) => vat.boxes[`box${n + 1}`]);
const firstReturnOf = ({ book, lines }) => deriveVatReturn(book, lines, { periodStart: FIRST_PERIOD.from, periodEnd: FIRST_PERIOD.to });

for (const product of ["ltd", "se"]) {
  test(`${product}: a first period of four months has its own boxes and lines, and File sends both of its days`, async ({ page }) => {
    test.setTimeout(240_000);
    const own = ownBook(product);
    const vat = await firstReturnOf(own);
    const quarter = await deriveVatReturn(own.book, own.lines, { periodEnd: FIRST_PERIOD.to });
    expect(figuresOf(vat)).not.toEqual(figuresOf(quarter));
    await openAtChat(page, product, own, { ...FIRST_PERIOD, boxes: figuresOf(vat) });
    await expect(view(page).locator(".filing-view-who")).toHaveText(
      `${own.book.entityInformation.organizationIdentifier}, 20 April to 31 July 2025`,
    );
    for (const [name, figure] of Object.entries(vat.boxes)) {
      expect(pounds(await box(page, name).locator(".filing-view-box-amount").innerText()), name).toBe(figure);
    }
    for (const name of ["box1", "box4", "box6", "box7"]) {
      await box(page, name).getByRole("button").click();
      const behind = vat.lines[name].filter((line) => line.contributes !== 0);
      expect(behind.every(({ date }) => date >= FIRST_PERIOD.from && date <= FIRST_PERIOD.to)).toBe(true);
      expect(new Set(behind.map(({ date }) => date.slice(0, 7))).size, `${name}'s months`).toBeGreaterThan(2);
      const amounts = await box(page, name).locator("tbody td.num").allInnerTexts();
      expect(amounts.map(pounds), name).toEqual(behind.map(({ contributes }) => contributes));
    }
    await looksRight(page, `${product}-first-period`, { widths: [1440, 390, 320] });
    const dates = await box(page, "box1")
      .locator("tbody td:first-child")
      .evaluateAll((cells) =>
        cells.map((cell) => {
          const words = document.createRange();
          words.selectNodeContents(cell);
          return words.getClientRects().length;
        }),
      );
    expect(Math.max(...dates), "a date's lines at 320 wide").toBeLessThanOrEqual(2);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const past = await box(page, "box1").evaluate((one) => {
        const table = one.querySelector("table").getBoundingClientRect();
        return table.right - one.getBoundingClientRect().right;
      });
      expect(past, `the lines end inside their box at ${width} wide`).toBeLessThanOrEqual(0);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    const sent = await fileAndRead(page);
    expect(sent.period).toEqual({ periodStart: FIRST_PERIOD.from, periodEnd: FIRST_PERIOD.to });
    expect(sent.figures).toMatchObject({ vatDueSales: vat.boxes.box1, vatReclaimedCurrPeriod: vat.boxes.box4 });
    expect(sent).not.toHaveProperty("notCovered");
  });
}

test("a first period stays in the address, after a reload and in a copied link", async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const own = ownBook("ltd");
  const boxes = figuresOf(await firstReturnOf(own));
  served = { status: 200, body: JSON.stringify(bookDocument(own)) };
  await open(page, savedLink(site.baseUrl, "ltd", `${bookOrigin}/api/v1/book-links/sealed`, { ...FIRST_PERIOD, boxes }));
  const kept = `${site.baseUrl}/ltd.html?open=${BOOK_ID}&view=file-vat&from=2025-04-20&to=2025-07-31`;
  for (const arrives of [() => {}, () => page.reload({ waitUntil: "domcontentloaded" })]) {
    await arrives();
    await expect(view(page).locator(".filing-view-who")).toContainText("20 April to 31 July 2025", { timeout: 30_000 });
    await expect(fileButton(page)).toBeEnabled();
    await expect(page).toHaveURL(kept);
  }
  await view(page).getByRole("button", { name: "Copy the link" }).click();
  await expect(view(page)).toContainText("The link is copied.");
  const copied = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  expect(copied.search).toBe("?view=file-vat&from=2025-04-20&to=2025-07-31");
  expect(new URLSearchParams(copied.hash.slice(1)).get("boxes")).toBe(boxes.map((figure) => figure.toFixed(2)).join(","));

  await view(page).getByRole("button", { name: "Open the DIYA-GL book" }).click();
  await expect(page).toHaveURL(`${site.baseUrl}/ltd.html?open=${BOOK_ID}&view=year&month=2025-04`);
});

test("a first day that is no date, or that has no last day, opens the page as a wrong last day does", async ({ page }) => {
  test.setTimeout(120_000);
  const whole = chatLink(site.baseUrl, "ltd", ownBook("ltd"), FIRST_PERIOD);
  const dates = "&from=2025-04-20&to=2025-07-31";
  expect(whole).toContain(dates);
  for (const wrong of ["&to=2025-02-30", "&from=2025-04-20", "&from=2025-02-30&to=2025-07-31", "&from=&to=2025-07-31"]) {
    await open(page, whole.replace(dates, wrong));
    await expect(page.locator(".year-table-scroll"), wrong).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".filing-view, .link-failure"), wrong).toHaveCount(0);
  }
});

test("a first day that the DIYA-GL book cannot answer from says why in the engine's words", async ({ page }) => {
  test.setTimeout(120_000);
  const own = ownBook("ltd");
  for (const period of [
    { from: "2025-03-10", to: "2025-07-31" },
    { from: "2025-08-01", to: "2025-07-31" },
  ]) {
    const refusal = await deriveVatReturn(own.book, own.lines, { periodStart: period.from, periodEnd: period.to }).then(
      () => null,
      (error) => error.message,
    );
    await openAtChat(page, "ltd", own, period);
    await expect(view(page).locator(".filing-view-note")).toHaveText(refusal);
    await expect(fileButton(page)).toHaveCount(0);
  }
  await looksRight(page, "first-day-refused", { widths: [1440, 390, 320] });
});

test("Open the DIYA-GL book shows the period's first month, a changed line changes the return, and Back returns to it", async ({
  page,
}) => {
  await openAtChat(page, "ltd", ownBook("ltd"), { to: "2025-09-30", boxes: [5580, 0, 5580, 5364, 216, 27900, 26820, 0, 0] });
  await view(page).getByRole("button", { name: "Open the DIYA-GL book" }).click();
  await expect(page.locator('.year-row[data-month="2025-07"]')).toHaveAttribute("aria-expanded", "true");
  await expect(page).toHaveURL(`${site.baseUrl}/ltd.html?open=${BOOK_ID}&view=year&month=2025-07`);
  await page.evaluate(() => {
    const { lines } = window.DiyaGlPage.currentBook();
    const at = lines.findIndex((line) => line.sourceJournalID === "sales" && line.postingDate.startsWith("2025-07"));
    return window.DiyaGlPage.setLines(lines.map((line, n) => (n === at ? { ...line, amount: line.amount + 1200 } : line)));
  });
  await page.goBack();
  await expect(view(page).locator(".filing-view-amount")).toHaveText("£416.00 to pay to HMRC", { timeout: 30_000 });
  // The person changed it here, so the chat's figure is no longer the one to match.
  await expect(fileButton(page)).toBeEnabled();
});

test("Copy the link copies the whole open book, and the link opens it in another browser", async ({ page, context, browser }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openAtChat(page);
  await expect(view(page)).toContainText("Anyone with the link can read this DIYA-GL book.");
  await view(page).getByRole("button", { name: "Copy the link" }).click();
  await expect(view(page)).toContainText("The link is copied.");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const elsewhere = await browser.newContext({ serviceWorkers: "block" });
  const other = await elsewhere.newPage();
  await other.addInitScript((origin) => (window.DIYA_GL_SUBMIT_TEST_ORIGIN = origin), SUBMIT);
  await other.goto(link, { waitUntil: "domcontentloaded" });
  await expect(view(other).locator(".filing-view-amount")).toHaveText("£1,821.00 to pay to HMRC", { timeout: 30_000 });
  await expect(view(other)).toContainText("From the DIYA-GL book in the link");
  await elsewhere.close();
});

test("a book too long for a link is downloaded in place of a copied link", async ({ page }) => {
  await page.addInitScript(() => {
    let handoff;
    Object.defineProperty(window, "DiyaGlSubmitHandoff", {
      get: () => handoff,
      set: (value) => (handoff = { ...value, bookLinkFragment: async () => null }),
    });
  });
  await openAtChat(page);
  await expect(view(page)).toContainText("Download the DIYA-GL book and open the file in Safari, Chrome or another browser.");
  await expect(view(page).getByRole("button", { name: "Copy the link" })).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    view(page).getByRole("button", { name: "Download the DIYA-GL book" }).first().click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
});

test("a different copy under the book's id moves to a new one and stays in the list", async ({ page }) => {
  await openAtChat(page);
  await openAtChat(page);
  await expect(view(page)).not.toContainText("a different copy");
  const books = () => page.evaluate(() => window.DiyaGlAutosave.listBooks());
  expect(await books()).toHaveLength(1);

  const changed = ownBook("ltd", ({ book, lines }) => ({ book, lines: lines.slice(0, -1) }));
  await openAtChat(page, "ltd", changed);
  await expect(view(page)).toContainText(
    "This browser also held a different copy of this DIYA-GL book. That copy is still in the list on the start page.",
  );
  const kept = await books();
  expect(kept).toHaveLength(2);
  const lines = await page.evaluate(
    async (ids) => Promise.all(ids.map(async (id) => (await window.DiyaGlAutosave.loadBook(id)).lines.length)),
    [BOOK_ID, kept.find((one) => one.bookId !== BOOK_ID).bookId],
  );
  expect(lines).toEqual([changed.lines.length, changed.lines.length + 1]);
});

test("a browser that keeps nothing still shows the return, says so, and leaves the link in the address", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
  const link = chatLink(site.baseUrl, "ltd", ownBook("ltd"));
  await open(page, link);
  await expect(fileButton(page)).toBeEnabled({ timeout: 30_000 });
  await expect(view(page)).toContainText(
    "This browser does not keep the DIYA-GL book. Use the button in the chat again if you close this page.",
  );
  expect(page.url()).toBe(link);
  await looksRight(page, "not-kept", { widths: [1280, 390] });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(fileButton(page)).toBeEnabled({ timeout: 30_000 });
});

test.describe("a link whose book does not open", () => {
  test.setTimeout(120_000);
  const sealed = () => savedLink(site.baseUrl, "ltd", `${bookOrigin}/api/v1/book-links/sealed`);

  test("a saved book's link after its time says so, and the account opens the same view", async ({ page }) => {
    served = { status: 404 };
    await open(page, sealed());
    const panel = failure(page, "This link has stopped working");
    await expect(panel).toContainText("A link to a saved DIYA-GL book works for 15 minutes.", { timeout: 30_000 });
    await expect(panel.getByRole("heading")).toBeFocused();
    await expect(panel.getByRole("link", { name: "Open it in your account" })).toHaveAttribute(
      "href",
      `${SUBMIT}/accounting/ltd.html?open=${BOOK_ID}&view=file-vat&to=2025-06-30`,
    );
    await expect(page.locator(".empty-state")).toHaveCount(0);
    await looksRight(page, "stopped");

    await open(page, savedLink(site.baseUrl, "ltd", `${bookOrigin}/api/v1/book-links/sealed`, FIRST_PERIOD));
    await expect(panel.getByRole("link", { name: "Open it in your account" })).toHaveAttribute(
      "href",
      `${SUBMIT}/accounting/ltd.html?open=${BOOK_ID}&view=file-vat&from=2025-04-20&to=2025-07-31`,
      { timeout: 30_000 },
    );

    // A practice's client's book opens as that client's.
    await open(page, savedLink(site.baseUrl, "ltd", `${bookOrigin}/api/v1/book-links/sealed`, { clientId: "client-7f3a21" }));
    await expect(panel.getByRole("link", { name: "Open it in your account" })).toHaveAttribute(
      "href",
      `${SUBMIT}/accounting/ltd.html?open=${BOOK_ID}&view=file-vat&to=2025-06-30&clientId=client-7f3a21`,
      { timeout: 30_000 },
    );
  });

  test("a cut link says that part is missing, and a file opens the same period in its place", async ({ page }) => {
    const whole = chatLink(site.baseUrl, "ltd", ownBook("ltd"));
    for (const cut of [whole.slice(0, -4000), whole.slice(0, whole.indexOf("&book="))]) {
      await open(page, cut);
      await expect(failure(page, "This link is not complete")).toBeVisible({ timeout: 30_000 });
    }
    await looksRight(page, "damaged");
    await page.locator("#link-failure-file").setInputFiles({
      name: "my-book.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(bookDocument(ownBook("ltd")))),
    });
    await expect(view(page).locator(".filing-view-amount")).toHaveText("£1,821.00 to pay to HMRC", { timeout: 30_000 });
    await expect(view(page)).toContainText("From the DIYA-GL book in the file that you opened");
  });

  test("no answer from Submit offers another try, which opens the book", async ({ page }) => {
    served = { status: "none" };
    await open(page, sealed());
    const panel = failure(page, "Your DIYA-GL book could not be fetched");
    await expect(panel).toContainText("Check your connection, then try again.", { timeout: 30_000 });
    await looksRight(page, "unavailable");
    served = { status: 200, body: JSON.stringify(bookDocument(ownBook("ltd"))) };
    await panel.getByRole("button", { name: "Try again" }).click();
    await expect(fileButton(page)).toBeEnabled({ timeout: 30_000 });
  });

  test("a browser that cannot expand the link says which can, and copies the link", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => delete window.DecompressionStream);
    const link = chatLink(site.baseUrl, "ltd", ownBook("ltd"));
    await open(page, link);
    const panel = failure(page, "This browser cannot open the link");
    await expect(panel).toBeVisible({ timeout: 30_000 });
    await looksRight(page, "browser");
    await panel.getByRole("button", { name: "Copy the link" }).click();
    await expect(panel).toContainText("The link is copied.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  });

  test("a link with no filing view keeps the start page's message", async ({ page }) => {
    await open(page, `${site.baseUrl}/ltd.html#book=${deflated({ product: "ltd" }).slice(0, 10)}`);
    await expect(page.locator("#empty-state-message")).toContainText("The book link is damaged", { timeout: 30_000 });
    await expect(page.locator(".link-failure")).toHaveCount(0);
  });
});
