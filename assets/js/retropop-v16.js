/* Retro Pop V16 public interactions. One existing audio engine
   (#pvAudioElement, alt4-shell.js) — this file only moves/paints the
   dock and hero art; it never creates audio, blocks submit, or
   redirects. Adapted from integrasi/interaksi-v16.js. */
(function () {
  "use strict";
  var root = document.documentElement;
  var footer = document.getElementById("studioFooter");
  var dock = document.getElementById("pvAudioDock");
  var toggle = document.getElementById("dockToggle");
  var audio = document.getElementById("pvAudioElement");
  var mobile = window.matchMedia("(max-width:700px)");

  /* Footer height token: desktop dock rests above the credits. */
  if (footer) {
    var measureCredits = function () {
      root.style.setProperty("--credits-height",
        Math.min(footer.offsetHeight, window.innerHeight * 0.64) + "px");
    };
    measureCredits();
    if (window.ResizeObserver) new ResizeObserver(measureCredits).observe(footer);
    window.addEventListener("resize", measureCredits);
  }

  /* Slider fill paint from the real media/volume state. */
  if (audio) {
    var sliders = [document.getElementById("pvAudioVolume"),
                   document.getElementById("pvAudioSeek")].filter(Boolean);
    var paint = function () {
      sliders.forEach(function (slider) {
        var min = Number(slider.min), max = Number(slider.max);
        var pct = max > min ? (slider.valueAsNumber - min) / (max - min) * 100 : 0;
        slider.style.setProperty("--fill", Math.max(0, Math.min(100, pct)) + "%");
      });
    };
    sliders.forEach(function (el) { el.addEventListener("input", paint); });
    ["timeupdate", "volumechange", "loadedmetadata", "emptied", "error"]
      .forEach(function (ev) {
        audio.addEventListener(ev, function () { requestAnimationFrame(paint); });
      });
    paint();
  }

  /* Hero parallax: record/notation move, sleeping mascot stays still.
     Precise pointer + no reduced motion only. */
  var home = document.getElementById("home");
  var art = home && home.querySelector("#poster .art");
  var title = home && home.querySelector("#poster h1 strong");
  if (home && art && title) {
    var hover = window.matchMedia(
      "(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)");
    var offset = function (x, y) {
      art.style.setProperty("--mx", x + "px");
      art.style.setProperty("--my", y + "px");
    };
    home.addEventListener("pointermove", function (e) {
      if (!hover.matches || window.innerWidth < 781) return;
      var box = home.getBoundingClientRect();
      offset(((e.clientX - box.left) / box.width - 0.5) * 22,
             ((e.clientY - box.top) / box.height - 0.5) * 16);
    });
    home.addEventListener("pointerleave", function () { offset(0, 0); });
    title.addEventListener("pointerenter", function () {
      if (!hover.matches || title.getAnimations({ subtree: true }).length) return;
      title.querySelectorAll("i").forEach(function (letter, i) {
        letter.animate(
          [{ translate: "0 0" }, { translate: "0 -.085em" }, { translate: "0 0" }],
          { duration: 310, delay: i * 35, easing: "ease-in-out" });
      });
    });
  }

  /* Compact mobile dock + desktop Track inset, same control IDs. */
  if (!dock || !toggle) return;
  function expand(open) {
    dock.classList.toggle("expanded", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label",
      open ? window.PVText("player_collapse_aria", "Collapse audio player") : window.PVText("player_expand_aria", "Expand audio player"));
  }
  dock.addEventListener("click", function (e) {
    if (mobile.matches &&
        e.target.closest("#dockToggle,.tt,#pvAudioCoverWrap")) {
      expand(!dock.classList.contains("expanded"));
    }
  });
  document.addEventListener("pointerdown", function (e) {
    if (!dock.contains(e.target)) expand(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && dock.classList.contains("expanded")) {
      expand(false); toggle.focus();
    }
  });
  function position() {
    if (mobile.matches) {
      dock.classList.toggle("travelling", window.scrollY > 70);
      dock.classList.remove("is-hidden");
      dock.style.removeProperty("--track-inset");
    } else {
      dock.classList.remove("travelling");
      expand(false);
      if (root.dataset.activeView === "track") dock.classList.remove("is-hidden");
      if (root.dataset.activeView === "track" && footer) {
        var visible = Math.max(0, window.innerHeight - footer.getBoundingClientRect().top);
        dock.style.setProperty("--track-inset", (visible + 10) + "px");
      } else {
        dock.style.removeProperty("--track-inset");
      }
    }
  }
  window.addEventListener("scroll", function () {
    if (mobile.matches && dock.classList.contains("expanded")) expand(false);
    position();
  }, { passive: true });
  window.addEventListener("resize", position);
  if (mobile.addEventListener) mobile.addEventListener("change", function () {
    expand(false); position();
  });
  new MutationObserver(function () { expand(false); position(); })
    .observe(root, { attributes: true, attributeFilter: ["data-active-view"] });
  var main = document.querySelector("main");
  if (main && window.ResizeObserver) new ResizeObserver(position).observe(main);
  position();
})();
