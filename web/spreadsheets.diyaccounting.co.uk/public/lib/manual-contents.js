// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The contents tree of a manual page: open beside the text on a wide screen,
// one closed line at the top on a narrow one, with the section on screen marked.
(function () {
  const contents = document.querySelector(".manual-contents");
  const summary = contents.querySelector("summary");
  const now = contents.querySelector(".contents-now");
  const wide = window.matchMedia("(min-width: 1024px)");
  const entries = [...contents.querySelectorAll("nav a")].map(function (link) {
    return { link: link, heading: document.getElementById(decodeURIComponent(link.hash.slice(1))) };
  });
  const openedHere = new Set();
  let current = null;

  // The twisties around a link, outermost last, inside the contents.
  function twistiesOf(link) {
    const found = [];
    for (let at = link.parentElement.closest("details"); at !== contents; at = at.parentElement.closest("details")) found.push(at);
    return found;
  }

  function chapterOf(link) {
    const outermost = twistiesOf(link).pop();
    return outermost ? outermost.querySelector("summary").textContent : link.textContent;
  }

  function mark() {
    const line = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 8;
    let next = null;
    for (const entry of entries) {
      if (entry.heading.getBoundingClientRect().top > line) break;
      next = entry;
    }
    if (next === current) return;
    if (current) current.link.removeAttribute("aria-current");
    current = next;
    now.textContent = current ? ": " + chapterOf(current.link) : "";
    const around = current ? twistiesOf(current.link) : [];
    for (const twisty of openedHere) {
      if (!around.includes(twisty)) {
        twisty.open = false;
        openedHere.delete(twisty);
      }
    }
    if (!current) return;
    current.link.setAttribute("aria-current", "location");
    for (const twisty of around) {
      if (!twisty.open) {
        twisty.open = true;
        openedHere.add(twisty);
      }
    }
    if (wide.matches) {
      const box = contents.getBoundingClientRect();
      const at = current.link.getBoundingClientRect();
      if (at.top < box.top || at.bottom > box.bottom) contents.scrollTop += at.top - box.top - box.height / 3;
    }
  }

  function fit() {
    contents.open = wide.matches;
  }

  let waiting = false;
  window.addEventListener(
    "scroll",
    function () {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(function () {
        waiting = false;
        mark();
      });
    },
    { passive: true },
  );
  wide.addEventListener("change", fit);
  contents.querySelector("nav").addEventListener("click", function (event) {
    if (event.target.closest("a") && !wide.matches) contents.open = false;
  });
  contents.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && contents.open && !wide.matches) {
      contents.open = false;
      summary.focus();
    }
  });
  // The contents are always on screen, so a link to them opens them there.
  document.addEventListener("click", function (event) {
    const link = event.target.closest('a[href="#' + contents.id + '"]');
    if (!link) return;
    event.preventDefault();
    contents.open = true;
    summary.focus();
  });
  fit();
  mark();
})();
