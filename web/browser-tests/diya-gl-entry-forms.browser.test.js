// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/diya-gl-entry-forms.browser.test.js
//
// The bank statement and the journal dialogs, in each product that offers them. A statement's
// lines are proposed, the person takes or leaves each, a second import of the file adds nothing,
// one undo takes the import back, and no check on the package fails. A journal enters only when it
// balances. An example takes neither, and a closed period refuses its days and says why.

import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import { startStaticServer } from "./serve.js";
import { checksTab, openView } from "./diya-gl-views.js";

const publicDir = path.join(process.cwd(), "web/diya-gl.co.uk/public");

let closeServer;
let baseUrl;

test.beforeAll(async () => {
  const server = await startStaticServer(publicDir, path.join(process.cwd(), "infra/main/resources/diya-gl-security-headers.json"));
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

test.afterAll(async () => {
  await closeServer();
});

const YEAR_ENDS = { ltd: "2026-03-31", se: "2026-04-05", bst: "2026-04-05", taxi: "2026-04-05" };

const STATEMENT = [
  "Date,Description,Paid out,Paid in,Balance",
  "02/06/2025,Northgate Contracts,,1200.00,1200.00",
  "03/06/2025,Timber Yard,240.00,,960.00",
  "30/06/2025,Account fee,5.50,,954.50",
  "",
].join("\n");

const csv = (text = STATEMENT, name = "june.csv") => ({ name, mimeType: "text/csv", buffer: Buffer.from(text, "utf8") });

async function newBook(page, product) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/${product}.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start a new book" }).click();
  await page.locator("#new-book-name").fill("Alder Trading");
  await page.locator("#new-book-year-end").fill(YEAR_ENDS[product]);
  await page.getByRole("button", { name: "Create book" }).click();
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
}

const lines = (page) => page.evaluate(() => window.DIYA_GL_SNAPSHOT.lines);
const book = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.DIYA_GL_SNAPSHOT.book)));
const dialogOf = (page) => page.locator("#entry-window");

async function fromRecords(page, name) {
  await page.getByRole("button", { name: "Records", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).click();
  await expect(dialogOf(page)).toBeVisible();
}

async function chooseStatement(page, file = csv()) {
  await fromRecords(page, "Import a bank statement");
  await page.locator("#statement-file").setInputFiles(file);
}

async function expectNoCheckFails(page) {
  const checks = await checksTab(page);
  await expect(checks.locator(".check-item").first()).toBeAttached();
  expect(await checks.locator(".check-item.fail").allInnerTexts()).toEqual([]);
  expect(await page.locator("[data-book-check].fail").allInnerTexts()).toEqual([]);
}

for (const product of ["ltd", "se"]) {
  test(`${product}: a statement of three lines enters once, a second import adds nothing, and undo takes it back`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await newBook(page, product);

    await chooseStatement(page);
    const dialog = dialogOf(page);
    await expect(dialog.locator("#statement-said")).toContainText("3 lines read from june.csv, 2 June to 30 June 2025.", {
      timeout: 30_000,
    });
    await expect(dialog.locator("#statement-said")).toContainText("come to the closing balance, £954.50.");
    await expect(dialog.locator("[data-statement-row]")).toHaveCount(3);
    await dialog.getByLabel("Code for 30 Jun 2025, Account fee").selectOption("B");
    await dialog.getByRole("button", { name: "Add 3 lines" }).click();
    await expect(page.locator("#toast")).toContainText("Added 3 lines to Current account from june.csv.", {
      timeout: 30_000,
    });
    await expect(page.locator('[aria-controls="tab-group-records"]')).toBeFocused();

    const added = await lines(page);
    expect(
      added.map((line) => [line.postingDate, line.debitCreditCode, line.amount, line["diya-gl:bankCode"], line.postingStatus]),
    ).toEqual([
      ["2025-06-02", "D", 1200, "DR", undefined],
      ["2025-06-03", "C", 240, "CR", undefined],
      ["2025-06-30", "C", 5.5, "B", undefined],
    ]);
    const withImport = await book(page);
    expect(withImport["diya-gl:importLog"]).toHaveLength(1);
    expect(withImport["diya-gl:importLog"][0].entryNumbers).toEqual(added.map((line) => line.entryNumber));
    expect(withImport["diya-gl:statementBalances"]).toEqual({ "current-account": [{ date: "2025-06-30", balance: 954.5 }] });
    await expectNoCheckFails(page);

    await chooseStatement(page);
    await expect(dialog.locator("#statement-said")).toContainText("Every line is in your records already", { timeout: 30_000 });
    await expect(dialog.locator(".is-reason")).toHaveText(
      added.map((line) => `Left out. It is in your records already, as ${line.entryNumber}.`),
    );
    await expect(dialog.getByRole("button", { name: /^Add/ })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Close" }).click();
    expect(await lines(page)).toHaveLength(3);

    await page.evaluate(() => window.DiyaGlPage.undo());
    expect(await lines(page)).toEqual([]);
    expect((await book(page))["diya-gl:statementBalances"]).toBeUndefined();
    expect(errors).toEqual([]);
  });
}

test("imported lines stand in the sorted grid, a search finds them, and Ctrl+Z takes the whole import back", async ({ page }) => {
  await newBook(page, "ltd");
  await chooseStatement(page);
  await expect(dialogOf(page).locator("[data-statement-row]")).toHaveCount(3, { timeout: 30_000 });
  await dialogOf(page).getByLabel("Code for 30 Jun 2025, Account fee").selectOption("B");
  await dialogOf(page).getByRole("button", { name: "Add 3 lines" }).click();
  await expect(page.locator("#toast")).toContainText("Added 3 lines", { timeout: 30_000 });

  await openView(page, "year");
  const toggle = page.locator("#entries-toggle");
  if ((await toggle.innerText()).includes("Show entries")) await toggle.click();
  await page.getByLabel("Find a line").fill("Timber");
  await expect(page.locator("[data-found-line]")).toHaveCount(1);
  await page.locator("[data-found-line]").click();
  await expect(page.locator(":focus")).toHaveValue(/Timber Yard/);
  const amounts = () =>
    page
      .locator('.entries-table[data-journal="bank"] tbody [data-amount-entry]')
      .evaluateAll((boxes) => boxes.map((box) => Number(box.value.replace(/[£,]/g, ""))));
  await page.locator('[data-sort-journal="bank"][data-sort-lines="amount"]').click();
  await expect.poll(amounts).toEqual([5.5, 240, 1200]);

  await page.locator("#entries-toggle").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("#toast")).toContainText("Undid: ", { timeout: 30_000 });
  expect(await lines(page)).toEqual([]);
  expect((await book(page))["diya-gl:importLog"]).toBeUndefined();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(page.locator("#toast")).toContainText("Redid: ", { timeout: 30_000 });
  expect(await lines(page)).toHaveLength(3);
  expect((await book(page))["diya-gl:statementBalances"]).toEqual({ "current-account": [{ date: "2025-06-30", balance: 954.5 }] });
});

test("an import and a journal keep a change that is still being worked out when they are added", async ({ page }) => {
  await newBook(page, "ltd");
  // Presses the dialog's button in the same moment as a change to the records starts.
  const pressDuringAChange = (id, number) =>
    page.evaluate(
      ([button, entryNumber]) => {
        const held = window.DiyaGlPage.currentBook().lines;
        const sale = {
          sourceJournalID: "sales",
          postingDate: "2025-07-01",
          accountMainID: "sales-product-a",
          amount: 60,
          detailComment: "Under way",
        };
        window.DiyaGlPage.setLines([...held, { ...sale, entryNumber, documentReference: entryNumber }], "a change under way");
        document.getElementById(button).click();
      },
      [id, number],
    );
  await chooseStatement(page);
  await expect(dialogOf(page).locator("[data-statement-row]")).toHaveCount(3, { timeout: 30_000 });
  await dialogOf(page).getByLabel("Code for 30 Jun 2025, Account fee").selectOption("B");
  const add = dialogOf(page).getByRole("button", { name: "Add 3 lines" });
  await pressDuringAChange(await add.getAttribute("id"), "HELD-1");
  await expect(page.locator("#toast")).toContainText("Added 3 lines", { timeout: 30_000 });
  expect((await lines(page)).map((line) => line.entryNumber)).toContain("HELD-1");
  expect(await lines(page)).toHaveLength(4);

  await fromRecords(page, "Add a journal");
  await fillJournal(page, {
    rows: [
      ["motor-expenses", "300", ""],
      ["consumable-materials", "", "300"],
    ],
  });
  const post = dialogOf(page).getByRole("button", { name: "Add the journal" });
  await pressDuringAChange(await post.getAttribute("id"), "HELD-2");
  await expect(page.locator("#toast")).toContainText("Added journal", { timeout: 30_000 });
  expect((await lines(page)).map((line) => line.entryNumber)).toContain("HELD-2");
  expect(await lines(page)).toHaveLength(7);
});

test("an import and changes to the book's details that wait for each other all land", async ({ page }) => {
  await newBook(page, "ltd");
  await chooseStatement(page);
  await expect(dialogOf(page).locator("[data-statement-row]")).toHaveCount(3, { timeout: 30_000 });
  await dialogOf(page).getByLabel("Code for 30 Jun 2025, Account fee").selectOption("B");
  const add = dialogOf(page).getByRole("button", { name: "Add 3 lines" });
  await page.evaluate(
    async (button) => {
      const { book: held } = window.DiyaGlPage.currentBook();
      const { commitBook } = window.DiyaGlPage.helpers;
      const employees = held.employees || [];
      const terms = { grossPay: 2000, payFrequency: "monthly", taxCode: "1257L" };
      const joined = (name) => ({ ...held, employees: [...employees, { employeeID: name.slice(0, 3), name, ...terms }] });
      const first = commitBook(joined("Ann Archer"), "add Ann Archer", "Added.");
      document.getElementById(button).click();
      const second = commitBook(joined("Bob Baker"), "add Bob Baker", "Added.");
      const entityInformation = { ...held.entityInformation, organizationIdentifier: "Alder and Sons" };
      const third = commitBook({ ...held, entityInformation }, "change the name", "Renamed.");
      await Promise.all([first, second, third]);
    },
    await add.getAttribute("id"),
  );
  expect(await lines(page)).toHaveLength(3);
  const after = await book(page);
  expect(after["diya-gl:importLog"]).toHaveLength(1);
  expect(after.employees.map((one) => one.name)).toEqual(["Ann Archer", "Bob Baker"]);
  expect(after.entityInformation.organizationIdentifier).toBe("Alder and Sons");
});

async function withSaleTo(page, customer) {
  await newBook(page, "ltd");
  await page.evaluate(
    (detailComment) =>
      window.DiyaGlPage.setLines(
        [
          {
            entryNumber: "S-1",
            sourceJournalID: "sales",
            postingDate: "2025-05-20",
            accountMainID: "sales-product-a",
            amount: 1200,
            documentType: "invoice",
            documentReference: "INV-1",
            detailComment,
            taxCode: "NA",
            taxRate: 0,
          },
        ],
        "add a sale",
      ),
    customer,
  );
}

const bankLines = async (page) => (await lines(page)).filter((line) => line.sourceJournalID === "bank");

test("a line that the person leaves stays out, and one whose customer the bank names is matched to the invoice", async ({ page }) => {
  await withSaleTo(page, "Northgate Contracts");
  await chooseStatement(page);
  const dialog = dialogOf(page);
  await expect(dialog.getByLabel("It pays Northgate Contracts, INV-1, £1,200.00.")).toBeChecked({ timeout: 30_000 });
  await dialog.getByLabel("Add 3 Jun 2025, Timber Yard").uncheck();
  await dialog.getByRole("button", { name: "Add 2 lines" }).click();
  await expect(page.locator("#toast")).toContainText("Added 2 lines", { timeout: 30_000 });
  const bank = await bankLines(page);
  expect(bank.map((line) => line.amount)).toEqual([1200, 5.5]);
  expect(bank[0]["diya-gl:settlesEntry"]).toMatchObject({ state: "confirmed", entries: [{ entryNumber: "S-1", amount: 1200 }] });
});

test("a receipt recoded to bank interest pays no invoice", async ({ page }) => {
  await withSaleTo(page, "Northgate Contracts");
  await chooseStatement(page);
  const dialog = dialogOf(page);
  const match = dialog.getByLabel(/^It pays Northgate Contracts/);
  await expect(match).toBeChecked({ timeout: 30_000 });
  await dialog.getByLabel("Code for 2 Jun 2025, Northgate Contracts").selectOption("K");
  await expect(match).toBeDisabled();
  await expect(match).not.toBeChecked();
  await dialog.getByRole("button", { name: "Add 3 lines" }).click();
  await expect.poll(() => bankLines(page), { timeout: 30_000 }).toHaveLength(3);
  expect((await bankLines(page))[0]).toMatchObject({ "diya-gl:bankCode": "K" });
  expect((await bankLines(page))[0]["diya-gl:settlesEntry"]).toBeUndefined();
});

test("another customer's invoice of the same amount is a question of its own, and taking the line does not answer it", async ({ page }) => {
  await withSaleTo(page, "Harbour Fittings");
  await chooseStatement(page);
  const dialog = dialogOf(page);
  const match = dialog.getByLabel(/^Does it pay Harbour Fittings, INV-1, £1,200\.00\?/);
  await expect(match).not.toBeChecked({ timeout: 30_000 });
  await dialog.getByRole("button", { name: "Add 3 lines" }).click();
  await expect.poll(() => bankLines(page), { timeout: 30_000 }).toHaveLength(3);
  expect((await bankLines(page)).map((line) => line["diya-gl:settlesEntry"])).toEqual([undefined, undefined, undefined]);

  await page.evaluate(() => window.DiyaGlPage.undo());
  await chooseStatement(page);
  await match.check();
  await dialog.getByRole("button", { name: "Add 3 lines" }).click();
  await expect.poll(async () => (await bankLines(page))[0]?.["diya-gl:settlesEntry"]?.state, { timeout: 30_000 }).toBe("confirmed");
});

test("a line close to one in the records stands beside it unticked, and enters when the person ticks it", async ({ page }) => {
  await newBook(page, "ltd");
  await chooseStatement(page);
  await dialogOf(page).getByRole("button", { name: "Add 3 lines" }).click();
  await expect.poll(() => lines(page)).toHaveLength(3);
  const held = (await lines(page))[1].entryNumber;

  // The next export of the same week names the yard another way, and holds the yard's second payment.
  const again = [
    "Date,Description,Paid out,Paid in,Balance",
    "03/06/2025,TIMBER YARD LEEDS,240.00,,960.00",
    "03/06/2025,Timber Yard,240.00,,720.00",
    "13/06/2025,Timber Yard,240.00,,480.00",
    "",
  ].join("\n");
  await chooseStatement(page, csv(again, "again.csv"));
  const dialog = dialogOf(page);
  const close = dialog.getByLabel("Add 3 Jun 2025, TIMBER YARD LEEDS");
  await expect(dialog.locator(".is-reason")).toHaveText([`Left out. It is in your records already, as ${held}.`], { timeout: 30_000 });
  await expect(close).toBeChecked();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await chooseStatement(page, csv(again.replace("03/06/2025,Timber Yard,240.00,,720.00\n", "").replace("480.00", "720.00"), "again.csv"));
  await expect(dialog.locator(".is-reason")).toHaveText(
    [`It may be in your records already: ${held}, 3 Jun 2025, Timber Yard, £240.00 out. Tick this line when it is another payment.`],
    { timeout: 30_000 },
  );
  await expect(close).not.toBeChecked();
  await close.check();
  await dialog.getByRole("button", { name: "Add 2 lines" }).click();
  await expect.poll(() => lines(page), { timeout: 30_000 }).toHaveLength(5);
});

test("a statement with no balance asks for both, and adds nothing until its lines agree with them", async ({ page }) => {
  await newBook(page, "ltd");
  await chooseStatement(page, csv("Date,Description,Amount\n02/06/2025,Northgate,1200.00\n13/06/2025,Timber Yard,-240.00\n", "plain.csv"));
  const dialog = dialogOf(page);
  await expect(dialog.locator("#statement-said")).toContainText("does not give its opening and closing balance", { timeout: 30_000 });
  await expect(dialog.locator("#statement-add")).toBeDisabled();
  await dialog.getByLabel("Opening balance on the statement").fill("0");
  await dialog.getByLabel("Closing balance on the statement").fill("950");
  await dialog.getByLabel("Closing balance on the statement").blur();
  await expect(dialog.locator("#statement-said")).toContainText("£10.00 apart", { timeout: 30_000 });
  await expect(dialog.locator("#statement-add")).toBeDisabled();
  await dialog.getByLabel("Closing balance on the statement").fill("960");
  await dialog.getByLabel("Closing balance on the statement").blur();
  await expect(dialog.getByRole("button", { name: "Add 2 lines" })).toBeEnabled({ timeout: 30_000 });
});

test("a file whose dates read both ways asks which with one of its own, and one with both orders names the line", async ({ page }) => {
  await newBook(page, "ltd");
  const both = STATEMENT.replace("30/06/2025", "04/06/2025");
  await chooseStatement(page, csv(both, "both.csv"));
  const dialog = dialogOf(page);
  const question = dialog.getByRole("group", { name: "What day is 02/06/2025, on line 2 of the file?" });
  await expect(question).toBeVisible({ timeout: 30_000 });
  await expect(dialog.locator("[data-statement-row]")).toHaveCount(0);
  await question.getByLabel("6 February 2025, the month first").check();
  await expect(dialog.locator("#statement-said")).toContainText("6 February to 6 April 2025", { timeout: 30_000 });
  await question.getByLabel("2 June 2025, the day first").check();
  await expect(dialog.locator("#statement-said")).toContainText("2 June to 4 June 2025", { timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: "Add 3 lines" })).toBeEnabled();

  await page.locator("#statement-file").setInputFiles(csv(STATEMENT.replace("03/06/2025", "06/28/2025"), "mixed.csv"));
  await expect(dialog.locator("#statement-said")).toContainText("line 3 (06/28/2025) is month first and line 4 (30/06/2025) is day first", {
    timeout: 30_000,
  });
  await expect(question).toHaveCount(0);
});

test("a month over what its sheet takes is warned about, stays whole in the book, and refuses the package", async ({ page }) => {
  await newBook(page, "ltd");
  const many = ["Date,Description,Paid out,Paid in,Balance"];
  for (let i = 1; i <= 196; i++) many.push(`${String(Math.ceil(i / 7)).padStart(2, "0")}/06/2025,Customer ${i},,10.00,${i * 10}.00`);
  await chooseStatement(page, csv(many.join("\n"), "many.csv"));
  const dialog = dialogOf(page);
  await expect(dialog.locator("#statement-full")).toContainText("June 2025 would have 196 receipts in this account.", { timeout: 30_000 });
  await dialog.getByLabel("Add 1 Jun 2025, Customer 1", { exact: true }).uncheck();
  await expect(dialog.locator("#statement-full")).toBeEmpty();
  await dialog.getByLabel("Add 1 Jun 2025, Customer 1", { exact: true }).check();
  await dialog.getByRole("button", { name: "Add 196 lines" }).click();
  await expect.poll(async () => (await lines(page)).length, { timeout: 30_000 }).toBe(196);
  const refusal = await page.evaluate(() =>
    window.DiyaGlPage.buildArtifact("package").then(
      () => "made",
      (error) => error.message,
    ),
  );
  expect(refusal).toContain("The book has 196 receipts in Jun for Currentaccount.xlsx; the month's sheet takes 195");
});

test("a row that cannot be read is named, and a statement in euros is refused", async ({ page }) => {
  await newBook(page, "ltd");
  await chooseStatement(page, csv(STATEMENT.replace("240.00,,960.00", "\u20ac240,,960.00"), "bad.csv"));
  const said = dialogOf(page).locator("#statement-said");
  await expect(said).toContainText("Line 3 of the file was not read: \u201c\u20ac240\u201d is not an amount.", { timeout: 30_000 });
  const euros = STATEMENT.trim()
    .split("\n")
    .map((line, index) => line + (index ? ",EUR" : ",Currency"))
    .join("\n");
  await page.locator("#statement-file").setInputFiles(csv(euros, "euros.csv"));
  await expect(said).toContainText("The statement is in EUR, and a DIYA-GL book is kept in pounds.", { timeout: 30_000 });
  await expect(dialogOf(page).locator("[data-statement-row]")).toHaveCount(0);
});

test("a file that is no statement, and a PDF, say what the page reads", async ({ page }) => {
  await newBook(page, "se");
  await chooseStatement(page, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  const said = dialogOf(page).locator("#statement-said");
  await expect(said).toContainText("This file is not a bank statement in CSV, Excel (.xlsx), OFX, QIF, CAMT.053 or MT940.", {
    timeout: 30_000,
  });
  await page.locator("#statement-file").setInputFiles({ name: "june.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await expect(said).toContainText("A .pdf file is not read here.");
});

async function fillJournal(page, { date = "30 June 2025", reason = "Van repair posted to consumables", rows }) {
  await page.locator("#journal-date").fill(date);
  await page.locator("#journal-reason").fill(reason);
  for (const [index, [account, debit, credit]] of rows.entries()) {
    await page.locator(`#journal-account-${index + 1}`).selectOption(account);
    await page.locator(`#journal-debit-${index + 1}`).fill(debit);
    await page.locator(`#journal-credit-${index + 1}`).fill(credit);
  }
}

test("ltd: a journal of two lines enters when it balances, moves the accounts, and undo or Reverse takes it back", async ({ page }) => {
  await newBook(page, "ltd");
  await fromRecords(page, "Add a journal");
  const dialog = dialogOf(page);
  await expect(page.locator("#journal-date")).toBeFocused();
  await expect(page.locator("#journal-reference")).toHaveValue("JNL-0001");
  // The bank, the fixed assets and the other accounts that a register keeps take no journal.
  await expect(
    page.locator('#journal-account-1 option[value="current-account"], #journal-account-1 option[value="fixed-asset-purchases"]'),
  ).toHaveCount(0);

  await fillJournal(page, {
    rows: [
      ["motor-expenses", "300", ""],
      ["consumable-materials", "", "250"],
    ],
  });
  await expect(dialog.locator("#journal-total")).toHaveText("Debits £300.00, credits £250.00. £50.00 apart.");
  await dialog.getByRole("button", { name: "Add the journal" }).click();
  await expect(dialog.locator("#journal-message")).toHaveText(
    "The debits and the credits are £50.00 apart. They have to come to the same.",
  );
  await page.locator("#journal-credit-2").fill("300");
  await expect(dialog.locator("#journal-total")).toContainText("They balance.");
  await dialog.getByRole("button", { name: "Add the journal" }).click();
  await expect(page.locator("#toast")).toContainText("Added journal JNL-0001 of £300.00.", { timeout: 30_000 });
  expect((await lines(page)).map((line) => [line.sourceJournalID, line.accountMainID, line.debitCreditCode, line.amount])).toEqual([
    ["journal", "motor-expenses", "D", 300],
    ["journal", "consumable-materials", "C", 300],
  ]);
  const profitAndLoss = () => page.evaluate(() => window.DIYA_GL_SNAPSHOT.results["MnthP&L"]);
  expect(await profitAndLoss()).toMatchObject({ B30: 300, B26: -300 });
  await expectNoCheckFails(page);

  await page.evaluate(() => window.DiyaGlPage.undo());
  expect(await lines(page)).toEqual([]);
  await page.evaluate(() => window.DiyaGlPage.redo());
  expect(await lines(page)).toHaveLength(2);

  await fromRecords(page, "Add a journal");
  await expect(page.locator("#journal-reference")).toHaveValue("JNL-0002");
  await dialog.getByRole("button", { name: "Reverse journal JNL-0001" }).click();
  await expect(page.locator("#toast")).toContainText("Reversed journal JNL-0001.", { timeout: 30_000 });
  expect(await profitAndLoss()).toMatchObject({ B30: 0, B26: 0 });
  await fromRecords(page, "Add a journal");
  await expect(dialog.locator(".journal-list li")).toHaveText(/^JNL-0001, 30 Jun 2025, £300\.00\. .*Reversed$/);
  await expect(dialog.getByRole("button", { name: /^Reverse/ })).toHaveCount(0);
});

test("a period that filed accounts have closed takes neither, and each says why", async ({ page }) => {
  await newBook(page, "ltd");
  await page.evaluate(() => {
    const { book } = window.DiyaGlPage.currentBook();
    const closed = {
      ...book,
      "diya-gl:periodCloses": [
        { periodStart: "2025-04-01", periodEnd: "2025-06-15", closedDate: "2025-07-01", reason: "The first months are agreed" },
      ],
    };
    return window.DiyaGlPage.helpers.commitBook(closed, "close the first months", null);
  });
  await expect.poll(async () => (await book(page))["diya-gl:periodCloses"]).toHaveLength(1);
  await chooseStatement(page);
  const dialog = dialogOf(page);
  await expect(dialog.locator(".is-reason").first()).toHaveText("Left out. It is in 1 April to 15 June 2025, which a filing has closed.", {
    timeout: 30_000,
  });
  await expect(dialog.getByRole("button", { name: "Add 1 line" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await fromRecords(page, "Add a journal");
  await fillJournal(page, {
    date: "1 June 2025",
    rows: [
      ["motor-expenses", "10", ""],
      ["consumable-materials", "", "10"],
    ],
  });
  await dialog.getByRole("button", { name: "Add the journal" }).click();
  await expect(dialog.locator("#journal-message")).toContainText("1 Jun 2025 cannot take a journal.", { timeout: 30_000 });
  await expect(page.locator("#journal-reason")).toHaveValue("Van repair posted to consumables");
});

test("an example takes neither and says why, and the File menu opens the statement too", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/ltd.html?example=ltd-brickwork-pro-vat`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".year-table-scroll, .month-cards").first()).toBeAttached({ timeout: 30_000 });
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("button", { name: "Import a bank statement" }).first().click();
  await expect(dialogOf(page)).toContainText("This is an example, so it takes no bank statement.");
  await dialogOf(page).getByRole("button", { name: "Close" }).click();
  await fromRecords(page, "Add a journal");
  await expect(dialogOf(page)).toContainText("This is an example, so it takes no journal.");
});

for (const product of ["bst", "taxi"]) {
  test(`${product}: a book with no bank and no trial balance offers neither`, async ({ page }) => {
    await newBook(page, product);
    await openView(page, "year");
    await expect(page.locator("[data-entry-window]")).toHaveCount(0);
    await expect(page.locator('[data-file-action="statement"]')).toHaveCount(0);
  });
}

for (const colorScheme of ["light", "dark"]) {
  test(`both dialogs pass axe and fit at 1440, 390 and 320 wide, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await newBook(page, "ltd");
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const name of ["Import a bank statement", "Add a journal"]) {
        await fromRecords(page, name);
        if (name.startsWith("Import")) {
          await page.locator("#statement-file").setInputFiles(csv());
          await expect(page.locator("#statement-add")).toBeEnabled({ timeout: 30_000 });
        } else await expect(page.locator("#journal-account-2")).toBeVisible();
        const { violations } = await new AxeBuilder({ page })
          .include("#entry-window")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((one) => `${one.id}: ${one.nodes[0].html}`)).toEqual([]);
        expect(await dialogOf(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `target/entry-forms/${name.split(" ")[0]}-${width}-${colorScheme}.png` });
        await page.keyboard.press("Escape");
        await expect(dialogOf(page)).toHaveCount(0);
      }
    }
  });
}
