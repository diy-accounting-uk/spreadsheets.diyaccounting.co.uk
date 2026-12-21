// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The step on the download page that points a reader at DIY Accounting Submit. It follows the
// product the reader picked and offers only a filing production has for that product. A product
// with no filing today (Basic Sole Trader, Payslips) gets no step.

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
    video: { youtubeId: "Hh5cqhoh0t0", title: "File a VAT return from an Excel spreadsheet with DIY Accounting Submit" },
  },
  TaxiDriver: {
    heading: "File this return with HMRC",
    text: "If your business is VAT registered, DIY Accounting Submit is HMRC recognised and files your VAT return. " + PRICE_LINE,
    campaign: "taxi-driver",
    video: { youtubeId: "Hh5cqhoh0t0", title: "File a VAT return from an Excel spreadsheet with DIY Accounting Submit" },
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
