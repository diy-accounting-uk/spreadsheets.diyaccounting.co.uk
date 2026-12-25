// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
//
// cheese-shop-driver.js -- the worked example ladder's last step (L8): the
// self-employed delivery driver's own year, kept on the Taxi Driver workbook.
// He owns the van that carries the cheese shop's orders, invoices the
// company a weekly fee for the deliveries and has a second customer, a dairy
// whose rounds he drives. His year is the tax year of the newest Taxi Driver
// package, 6 April 2026 to 5 April 2027, and opens on his own figures: the
// workbook carries no balance sheet, and he bought his van in the year.

import { accountOfLongCode } from "./account-codes.js";
import { buildNewBook } from "./diya-gl-new-book.js";
import { COUNTERPARTIES, addDays, monthDays, numbered } from "./cheese-shop.js";
import { COMPANY } from "./cheese-shop-company.js";

export const DRIVER_YEAR_START = "2026-04-06";
export const DRIVER_YEAR_END = "2027-04-05";

// The last day the driver's entries reach: the Taxi Driver month tabs run
// from April to March, so an entry dated 1 to 5 April has no day to go on.
const LAST_ENTRY_DAY = "2027-03-31";

export const DRIVER = {
  name: COUNTERPARTIES.driver,
  business: "Okafor Courier",
  description: "Van deliveries and courier rounds",
  addressLine: "3 Station Yard",
  town: "Settle",
  postcode: "BD24 9ZY",
  telephone: "01729 555 0177",
  utr: "3456789012",
  nino: "AB345678C",
};

// The weekly delivery fee the company pays, and the first Friday it invoiced
// in the company's year, the fee numbered DO-001.
export const DELIVERY_FEE = 120;
const FIRST_COMPANY_FRIDAY = "2026-04-03";

// The business miles of each round: the Friday deliveries for the shop and
// the Tuesday collections for the dairy.
const FRIDAY_MILES = 70;
const TUESDAY_MILES = 120;
const DAIRY_ROUND = 340;

export const VAN = {
  assetID: "DO-VAN-1",
  class: "motorVehicles",
  van: true,
  description: "Used small panel van",
  cost: 11400,
  acquiredDate: "2026-04-20",
};

function weekdaysFrom(first) {
  const days = [];
  for (let day = first; day <= LAST_ENTRY_DAY; day = addDays(day, 7)) days.push(day);
  return days;
}

// The fee for one week's deliveries, numbered as the company numbers it.
export function deliveryFeeReference(friday) {
  const weeks = Math.round((Date.parse(`${friday}T00:00:00Z`) - Date.parse(`${FIRST_COMPANY_FRIDAY}T00:00:00Z`)) / (7 * 86400000));
  return `DO-${String(weeks + 1).padStart(3, "0")}`;
}

export function driverFridays() {
  return weekdaysFrom("2026-04-10");
}

function driverLines() {
  const lines = [];
  const push = (line) => lines.push({ taxCode: "OS", taxRate: 0, ...line });
  const miles = (quantity, description) => ({
    measurableQuantity: quantity,
    measurableUnitOfMeasure: "miles",
    measurableDescription: description,
  });
  for (const day of driverFridays()) {
    push({
      sourceJournalID: "sales",
      postingDate: day,
      accountMainID: accountOfLongCode("taxi", "fares"),
      amount: DELIVERY_FEE,
      documentType: "invoice",
      documentReference: deliveryFeeReference(day),
      detailComment: COMPANY.name,
      lineItemComment: "Week's deliveries to cafes and customers",
      paymentMethod: "bank-transfer",
      ...miles(FRIDAY_MILES, "Business miles on the cheese shop's deliveries"),
    });
    push({
      sourceJournalID: "purchases",
      postingDate: day,
      accountMainID: accountOfLongCode("taxi", "other-expenses"),
      amount: 6,
      documentType: "receipt",
      documentReference: `PARK-${day.replaceAll("-", "")}`,
      detailComment: "Market Place car park",
      lineItemComment: "Parking while loading the shop's orders",
      paymentMethod: "debit-card",
    });
  }
  weekdaysFrom("2026-04-07").forEach((day, index) =>
    push({
      sourceJournalID: "sales",
      postingDate: day,
      accountMainID: accountOfLongCode("taxi", "fares"),
      amount: DAIRY_ROUND,
      documentType: "invoice",
      documentReference: `OC-${String(101 + index)}`,
      detailComment: COUNTERPARTIES.dairy,
      lineItemComment: "Milk and cheese collection round",
      paymentMethod: "bank-transfer",
      ...miles(TUESDAY_MILES, "Business miles on the dairy round"),
    }),
  );
  weekdaysFrom("2026-04-06").forEach((day, index) =>
    push({
      sourceJournalID: "purchases",
      postingDate: day,
      accountMainID: accountOfLongCode("taxi", "fuel"),
      amount: 55,
      documentType: "receipt",
      documentReference: `FUEL-${String(index + 1).padStart(2, "0")}`,
      detailComment: "Diesel",
      lineItemComment: "Van fuel for the week",
      paymentMethod: "debit-card",
    }),
  );
  push({
    "sourceJournalID": "purchases",
    "postingDate": VAN.acquiredDate,
    "accountMainID": accountOfLongCode("taxi", "fixed-asset-purchases"),
    "amount": VAN.cost,
    "documentType": "invoice",
    "documentReference": "RVM-7712",
    "detailComment": "Wenning Vale Motors",
    "lineItemComment": VAN.description,
    "paymentMethod": "bank-transfer",
    "diya-gl:assetID": VAN.assetID,
  });
  push({
    sourceJournalID: "purchases",
    postingDate: VAN.acquiredDate,
    accountMainID: accountOfLongCode("taxi", "road-tax-and-insurance"),
    amount: 1150,
    documentType: "invoice",
    documentReference: "KVI-26-0420",
    detailComment: "Kingsdale Van Insurance",
    lineItemComment: "Van insurance for business use, a year",
    paymentMethod: "bank-transfer",
  });
  push({
    sourceJournalID: "purchases",
    postingDate: VAN.acquiredDate,
    accountMainID: accountOfLongCode("taxi", "road-tax-and-insurance"),
    amount: 345,
    documentType: "receipt",
    documentReference: "VED-26-0420",
    detailComment: "DVLA",
    lineItemComment: "Van road tax for a year",
    paymentMethod: "debit-card",
  });
  push({
    sourceJournalID: "purchases",
    postingDate: "2026-10-14",
    accountMainID: accountOfLongCode("taxi", "repairs-and-maintenance"),
    amount: 380,
    documentType: "invoice",
    documentReference: "SG-4471",
    detailComment: "Settle Garage",
    lineItemComment: "Van service and brake pads",
    paymentMethod: "debit-card",
  });
  monthDays(12).forEach((day, index) => {
    push({
      sourceJournalID: "purchases",
      postingDate: day,
      accountMainID: accountOfLongCode("taxi", "general-admin"),
      amount: 25,
      documentType: "invoice",
      documentReference: `MOB-${String(index + 1).padStart(2, "0")}`,
      detailComment: "Mobile phone",
      lineItemComment: "Phone for bookings and delivery notes",
      paymentMethod: "direct-debit",
    });
    push({
      sourceJournalID: "purchases",
      postingDate: day,
      accountMainID: accountOfLongCode("taxi", "bank-charges"),
      amount: 8,
      documentType: "receipt",
      documentReference: `BANK-${String(index + 1).padStart(2, "0")}`,
      detailComment: "Bank",
      lineItemComment: "Business account fee",
      paymentMethod: "direct-debit",
    });
  });
  push({
    sourceJournalID: "purchases",
    postingDate: "2027-01-20",
    accountMainID: accountOfLongCode("taxi", "legal-and-professional"),
    amount: 300,
    documentType: "invoice",
    documentReference: "PA-2701",
    detailComment: COUNTERPARTIES.accountant,
    lineItemComment: "Self Assessment return",
    paymentMethod: "bank-transfer",
  });
  return lines.filter((line) => line.postingDate >= DRIVER_YEAR_START);
}

/** L8: the delivery driver's own year on the Taxi Driver workbook. */
export function l8({ seRates }) {
  const book = buildNewBook({ product: "taxi", businessName: DRIVER.business, yearEnd: DRIVER_YEAR_END }, seRates);
  book.documentInfo.entriesComment =
    "The cheese shop's delivery driver: weekly fees from the company, a dairy round, his own van under the annual investment allowance, which keeps him on the actual costs";
  Object.assign(book.entityInformation, {
    "organizationDescription": DRIVER.description,
    "organizationAddressLine": DRIVER.addressLine,
    "organizationTown": DRIVER.town,
    "organizationPostcode": DRIVER.postcode,
    "organizationTelephone": DRIVER.telephone,
    "taxRegistrationNumber": DRIVER.utr,
    "taxAuthorityIdentifier": "HMRC",
    "diya-gl:nino": DRIVER.nino,
  });
  book.fixedAssets = [VAN];
  return { book, lines: numbered(driverLines()) };
}
