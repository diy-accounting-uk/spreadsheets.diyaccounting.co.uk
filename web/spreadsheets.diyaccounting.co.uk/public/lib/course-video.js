// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Plays a lesson's video in its place on a course page. The page holds a link to the unit's full video;
// here a button takes the link's place, the link goes under it, and a press puts YouTube's player where
// the button was. Nothing loads from YouTube before a press. A press on another lesson's button puts the
// first lesson's button back, so one video plays at a time.

(function () {
  // The privacy-enhanced host: YouTube sets no cookie until the reader plays the video.
  var PLAYER = "https://www.youtube-nocookie.com/embed/";
  var playing = null;

  function player(box) {
    var frame = document.createElement("iframe");
    frame.className = "course-video-player";
    frame.title = box.dataset.title;
    frame.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    frame.src = PLAYER + encodeURIComponent(box.dataset.youtubeId) + "?rel=0&autoplay=1";
    return frame;
  }

  document.querySelectorAll(".course-video").forEach(function (box) {
    var full = document.createElement("p");
    full.className = "course-video-full";
    full.append(box.querySelector("a"));
    box.after(full);
    var button = document.createElement("button");
    button.type = "button";
    button.className = "course-video-play";
    button.textContent = box.dataset.play;
    button.addEventListener("click", function () {
      if (playing) playing.box.replaceChildren(playing.button);
      playing = { box: box, button: button };
      var frame = player(box);
      box.replaceChildren(frame);
      frame.focus();
    });
    box.replaceChildren(button);
  });
})();
