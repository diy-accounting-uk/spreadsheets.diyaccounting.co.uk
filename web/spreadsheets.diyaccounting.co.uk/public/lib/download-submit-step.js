// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The step on the download page that points a reader at DIY Accounting Submit. It follows the
// product the reader picked and offers only a filing production has for that product. A product
// with no filing today (Basic Sole Trader, Payslips) gets no step. The product's guide and its
// video sit beside it: one line under the download button, and what to do next after a download.

var PRICE_LINE = "It costs £9.99 a year (£0.99 a month), with a free day pass to try it.";

var SUBMIT_STEPS_BY_PRODUCT = {
  Company: {
    heading: "File your accounts with Companies House",
    text:
      "DIY Accounting Submit files micro-entity and small company accounts and confirmation statements to Companies House. " + PRICE_LINE,
    campaign: "company",
    video: { youtubeId: "QcUw4ohqQ_I", title: "File micro-entity accounts online with DIY Accounting Submit" },
  },
  SelfEmployed: {
    heading: "File this return with HMRC",
    text: "If your business is VAT registered, DIY Accounting Submit is HMRC recognised and files your VAT return. " + PRICE_LINE,
    campaign: "self-employed",
    video: { youtubeId: "7UVVMSwuTyE", title: "File a VAT return from an Excel spreadsheet with DIY Accounting Submit" },
  },
  TaxiDriver: {
    heading: "File this return with HMRC",
    text: "If your business is VAT registered, DIY Accounting Submit is HMRC recognised and files your VAT return. " + PRICE_LINE,
    campaign: "taxi-driver",
    video: { youtubeId: "7UVVMSwuTyE", title: "File a VAT return from an Excel spreadsheet with DIY Accounting Submit" },
  },
};

var SUBMIT_STEP_LINK_TEXT = "File with DIY Accounting Submit";

// The privacy-enhanced host: YouTube sets no cookie until the reader plays the video.
var SUBMIT_VIDEO_EMBED_BASE = "https://www.youtube-nocookie.com/embed/";

// The step for a product id and a placement (download or donate-thanks), or null for no step.
function submitStepForProduct(productId, medium) {
  var step = SUBMIT_STEPS_BY_PRODUCT[productId];
  if (!step) return null;
  return {
    heading: step.heading,
    text: step.text,
    linkText: SUBMIT_STEP_LINK_TEXT,
    href:
      "https://submit.diyaccounting.co.uk/?utm_source=spreadsheets&utm_medium=" +
      encodeURIComponent(medium) +
      "&utm_campaign=" +
      encodeURIComponent(step.campaign),
    videoSrc: SUBMIT_VIDEO_EMBED_BASE + encodeURIComponent(step.video.youtubeId) + "?rel=0",
    videoTitle: step.video.title,
  };
}

// Show the step's video after its link, made once per section and kept in step with the product.
function renderSubmitVideo(section, step) {
  var frame = section.querySelector("iframe.submit-step-video");
  if (!frame) {
    frame = document.createElement("iframe");
    frame.className = "submit-step-video";
    frame.setAttribute("loading", "lazy");
    frame.setAttribute("allow", "encrypted-media; picture-in-picture; fullscreen");
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    section.appendChild(frame);
  }
  frame.setAttribute("title", step.videoTitle);
  if (frame.getAttribute("src") !== step.videoSrc) frame.setAttribute("src", step.videoSrc);
}

// Fill one step section from its step, or hide the section when there is none.
function renderSubmitStep(section, step) {
  if (!section) return;
  if (!step) {
    // A hidden frame keeps playing its sound, so the video goes with the step.
    var frame = section.querySelector("iframe.submit-step-video");
    if (frame) frame.remove();
    section.classList.add("hidden");
    return;
  }
  section.querySelector("h3").textContent = step.heading;
  section.setAttribute("aria-label", step.heading);
  section.querySelector("p").textContent = step.text;
  var link = section.querySelector("a");
  link.textContent = step.linkText;
  link.setAttribute("href", step.href);
  renderSubmitVideo(section, step);
  section.classList.remove("hidden");
}

// Each product's guide: its web page and video, what its zip holds, the workbook to open first
// and the first thing the guide has the reader do there.
var GUIDES_BY_PRODUCT = {
  BasicSoleTrader: {
    name: "Basic Sole Trader",
    page: "guides/bst.html",
    youtubeId: "R61DoW7r9vE",
    workbooks: 1,
    holds: "one workbook and its user guide",
    openFirst: "the workbook, whose name starts with Financialaccounts",
    firstStep: { text: "type your business details on the Business Details sheet", anchor: "bst-business-details" },
  },
  SelfEmployed: {
    name: "Self Employed",
    page: "guides/se.html",
    youtubeId: "UquPuaZjw78",
    workbooks: 9,
    holds: "nine workbooks, the Self Employed user guide and the Payslip user guide",
    openFirst: "Financialaccounts.xlsx",
    firstStep: { text: "type your business details on the Business Details tab", anchor: "se-business-details" },
  },
  Company: {
    name: "Company",
    page: "guides/ltd.html",
    youtubeId: "yjLk6bHKTII",
    workbooks: 13,
    holds: "13 workbooks, a dividend voucher, the Company Accounts user guide and the Payslip user guide",
    openFirst: "Financialaccounts.xlsx",
    firstStep: { text: "type the company's details on the OpenAccounts tab", anchor: "ltd-corporate-details" },
  },
  TaxiDriver: {
    name: "Taxi Driver",
    page: "guides/taxi.html",
    youtubeId: "gd7-XuT3PUg",
    workbooks: 1,
    holds: "one workbook and its user guide",
    openFirst: "the workbook, whose name starts with Financialaccounts",
    firstStep: { text: "type your business details on the Business Details sheet", anchor: "taxi-business-details" },
  },
  Payslip05: {
    name: "Payslip",
    page: "guides/payslip.html",
    youtubeId: "K7iJlhuR1-o",
    workbooks: 1,
    holds: "one workbook and its user guide",
    openFirst: "Payslips.xlsx",
    firstStep: { text: "type your business details on the Employee sheet", anchor: "payslip-business-details" },
  },
};

function guideLink(href, text) {
  var link = document.createElement("a");
  link.href = href;
  link.textContent = text;
  return link;
}

// "Read the Self Employed guide · Watch the video", or an empty, hidden line for no guide.
function renderGuideLine(line, productId) {
  var guide = GUIDES_BY_PRODUCT[productId];
  line.replaceChildren();
  line.classList.toggle("hidden", !guide);
  if (!guide) return;
  line.append(
    guideLink(guide.page, "Read the " + guide.name + " guide"),
    " \u00b7 ",
    guideLink("https://www.youtube.com/watch?v=" + encodeURIComponent(guide.youtubeId), "Watch the video"),
  );
}

// What to do with the zip that has just been downloaded.
function renderAfterDownload(container, productId) {
  var guide = GUIDES_BY_PRODUCT[productId];
  container.replaceChildren();
  container.classList.toggle("hidden", !guide);
  if (!guide) return;
  var heading = document.createElement("h3");
  heading.textContent = "What to do next";
  var holds = document.createElement("p");
  holds.textContent = "The " + guide.name + " zip holds " + guide.holds + ".";
  var steps = document.createElement("ol");
  var unzip = document.createElement("li");
  unzip.textContent =
    "Right-click the zip and choose Extract All." + (guide.workbooks > 1 ? " Keep the workbooks together in the new folder." : "");
  var open = document.createElement("li");
  open.textContent = "Open " + guide.openFirst + (guide.workbooks > 1 ? " first, then the other workbooks." : ".");
  var first = document.createElement("li");
  first.append("Start with the guide's first step: ", guideLink(guide.page + "#" + guide.firstStep.anchor, guide.firstStep.text), ".");
  steps.append(unzip, open, first);
  var line = document.createElement("p");
  line.className = "guide-line";
  renderGuideLine(line, productId);
  container.append(heading, holds, steps, line);
}

// An empty step section for renderSubmitStep, for a page whose own markup holds none.
function newSubmitStepSection() {
  var section = document.createElement("section");
  section.className = "submit-step hidden";
  var link = document.createElement("a");
  link.className = "btn-download";
  var linkLine = document.createElement("p");
  linkLine.append(link);
  section.append(document.createElement("h3"), document.createElement("p"), linkLine);
  return section;
}
