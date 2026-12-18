/* Perivelle Alt 4 sections (Task B), fills the shell slots from the
   live CMS data layer. Sources, in order of preference:
   window.perivellePublicCmsData (raw /api/public-cms?resource=all) and
   window.perivelleSiteSettings (legacy settings + public-cms.js
   projection), delivered by alt4-shell.js via
   perivelle-public-cms-ready / perivelle:settings-ready.
   No new endpoints, no schema change, live JS files unmodified. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.from((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var clean = function (s) { return String(s == null ? "" : s).trim(); };
  var safeHttps = function (v) { try { var u = new URL(String(v || "")); return u.protocol === "https:" ? u.href : ""; } catch (e) { return ""; } };
  var arr = function (v) { return Array.isArray(v) ? v : []; };
  var formatDate = function (value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return "Release date to be announced";
    var d = new Date(value + "T00:00:00");
    return isNaN(d.getTime()) ? "Release date to be announced"
      : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  var settings = null, cms = null;
  var filters = { service: "", creator: "" };
  var CHAPTER_NOTES = {
    "bgm": "Loops that never let the room go quiet.",
    "sound alerts": "Little sounds your chat will remember.",
    "stinger": "Three seconds that say: we're live.",
    "og song": "A song only your world could sing.",
    "lore music": "Music for the story behind the stream.",
    "podcast": "Voices, framed in sound."
  };

  /* ---------- unified works model ---------- */
  function producersById() {
    var map = {};
    arr(cms && cms.producers).forEach(function (p) { map[p.producer_id] = clean(p.display_name); });
    arr(settings && settings.studio_producers).forEach(function (p) { if (!map[p.id]) map[p.id] = clean(p.name); });
    return map;
  }
  function durationOf(work) {
    var m = (work && work.metadata) || {};
    return clean(m.duration || m.duration_label || work.duration || "");
  }
  function unifiedWorks() {
    var names = producersById();
    if (cms && arr(cms.works).length) {
      var catName = {};
      arr(cms.categories).forEach(function (c) { catName[c.category_id] = clean(c.name); });
      var credits = {};
      arr(cms.work_producers).slice()
        .sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); })
        .forEach(function (cr) {
          (credits[cr.work_id] = credits[cr.work_id] || []).push({
            id: cr.producer_id, name: names[cr.producer_id] || "", role: clean(cr.credit_role) || "Producer"
          });
        });
      return arr(cms.works).slice()
        .sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); })
        .map(function (w) {
          return {
            id: w.work_id, title: clean(w.title) || "Untitled work", desc: clean(w.description),
            catId: w.category_id || "", catName: catName[w.category_id] || "Works",
            audio: safeHttps(w.audio_url), video: safeHttps(w.video_url), cover: safeHttps(w.cover_image_url),
            featured: w.is_featured === true, duration: durationOf(w), credits: credits[w.work_id] || []
          };
        });
    }
    /* projection fallback (settings only): featured_portfolio + portfolio_videos */
    var works = [], seen = {};
    arr(settings && settings.featured_portfolio).forEach(function (w) {
      seen[w.id] = true;
      works.push({ id: w.id, title: clean(w.title) || "Untitled work", desc: clean(w.description),
        catId: w.category || "", catName: clean(w.category) || "Works",
        audio: safeHttps(w.audio_url), video: safeHttps(w.video_url), cover: safeHttps(w.image),
        featured: true, duration: durationOf(w),
        credits: arr(w.credits).map(function (c) { return { id: c.producer_id, name: names[c.producer_id] || "", role: c.role || "Producer" }; }) });
    });
    arr(settings && settings.portfolio_videos).forEach(function (cat) {
      arr(cat.video_works).forEach(function (w, i) {
        if (seen[w.work_id]) return; seen[w.work_id] = true;
        works.push({ id: w.work_id, title: clean(w.title) || "Untitled work", desc: clean(w.description),
          catId: cat.id, catName: clean(cat.name), audio: "", video: safeHttps(arr(cat.videos)[i]),
          cover: "", featured: false, duration: durationOf(w),
          credits: arr(w.credits).map(function (c) { return { id: c.producer_id, name: names[c.producer_id] || "", role: c.role || "Producer" }; }) });
      });
      arr(cat.audio_works).forEach(function (w) {
        if (seen[w.work_id]) return; seen[w.work_id] = true;
        works.push({ id: w.work_id, title: clean(w.title) || "Untitled work", desc: clean(w.description),
          catId: cat.id, catName: clean(cat.name), audio: safeHttps(w.audio_url), video: "",
          cover: safeHttps(w.cover_image_url), featured: false, duration: durationOf(w),
          credits: arr(w.credits).map(function (c) { return { id: c.producer_id, name: names[c.producer_id] || "", role: c.role || "Producer" }; }) });
      });
    });
    return works;
  }
  function categories() {
    if (cms && arr(cms.categories).length) {
      return arr(cms.categories).slice()
        .sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); })
        .map(function (c) { return { id: c.category_id, name: clean(c.name) }; });
    }
    return arr(settings && settings.portfolio_categories).map(function (c) { return { id: c.id, name: clean(c.name) }; });
  }
  function producers() {
    var list = arr(settings && settings.studio_producers).filter(function (p) { return p && p.active !== false; });
    if (list.length) return list;
    return arr(cms && cms.producers).map(function (p) {
      return { id: p.producer_id, name: clean(p.display_name), role: clean(p.role_title),
        bio: clean(p.biography), tags: arr(p.specializations).length ? p.specializations : arr(p.genres),
        photo: safeHttps(p.avatar_url) };
    });
  }

  /* ---------- play delegation: every play button drives the one player ---------- */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("[data-play-btn]");
    if (btn) {
      e.preventDefault(); e.stopPropagation();
      if (window.perivellePlayTrack) {
        window.perivellePlayTrack({ title: btn.dataset.title, artist: btn.dataset.artist || "Perivelle Studio", src: btn.dataset.src, cover: btn.dataset.cover || "" });
      }
      return;
    }
    var row = e.target.closest && e.target.closest("[data-expand]");
    if (row) {
      var item = row.closest(".witem");
      if (item) {
        var open = item.classList.toggle("open");
        row.setAttribute("aria-expanded", String(open));
      }
    }
  });
  function playBtn(work, cls) {
    if (!work.audio) return "";
    return '<button class="' + (cls || "pbtn") + '" type="button" data-play-btn data-src="' + esc(work.audio) +
      '" data-title="' + esc(work.title) + '" data-cover="' + esc(work.cover) +
      '" aria-label="Play ' + esc(work.title) + '">▶</button>';
  }
  function creditLine(work) {
    var parts = work.credits.filter(function (c) { return c.name; })
      .map(function (c) { return c.name + (c.role ? " · " + c.role : ""); });
    return parts.length ? parts.join(" / ") : "";
  }

  /* ---------- Selected Works storyboard (featured only) ---------- */
  function renderSelected(works) {
    var section = $("#selected"), board = $("[data-board]");
    if (!section || !board) return;
    var featured = works.filter(function (w) { return w.featured; });
    if (!featured.length) { section.hidden = true; board.innerHTML = ""; return; }
    section.hidden = false;
    board.innerHTML = featured.map(function (w, i) {
      var film = w.cover
        ? '<div class="film g' + (i % 3 + 1) + '"><img src="' + esc(w.cover) + '" alt="" loading="lazy"><span>' + esc(w.title) + "</span></div>"
        : '<div class="film g' + (i % 3 + 1) + '"><span>' + esc(w.title) + "</span></div>";
      var action = w.audio ? playBtn(w)
        : (w.video ? '<a href="' + esc(w.video) + '" target="_blank" rel="noopener noreferrer">Watch ↗</a>' : "");
      return '<article class="frame" data-featured="true">' + film + '<div class="fb">' +
        '<span class="cat">' + esc(w.catName.toUpperCase()) + (w.duration ? " · " + esc(w.duration) : "") +
        ' <span class="feat">★ FEATURED</span></span><b>' + esc(w.title) + "</b>" +
        (w.desc ? "<p>" + esc(w.desc) + "</p>" : "") +
        (creditLine(w) ? '<p class="credits-line">' + esc(creditLine(w)) + "</p>" : "") +
        '<div class="frow">' + action +
        '<a href="#commission-request" data-drawer-open>Commission something like this</a></div></div></article>';
    }).join("");
    updateBoardProgress();
  }
  var boardRaf = 0;
  function updateBoardProgress() {
    if (boardRaf) return;
    boardRaf = requestAnimationFrame(function () {
      boardRaf = 0;
      var board = $("[data-board]"), bar = $("[data-board-progress]");
      if (!board || !bar) return;
      var max = board.scrollWidth - board.clientWidth;
      var pct = max > 0 ? 0.12 + (board.scrollLeft / max) * 0.88 : 1;
      bar.style.transform = "scaleX(" + pct + ")";
    });
  }
  (function boardNav() {
    var board = $("[data-board]"); if (!board) return;
    board.addEventListener("scroll", updateBoardProgress, { passive: true });
    var step = function () { var f = board.querySelector(".frame"); return f ? f.offsetWidth + 16 : 320; };
    var prev = $("[data-board-prev]"), next = $("[data-board-next]");
    if (prev) prev.addEventListener("click", function () { board.scrollBy({ left: -step(), behavior: "smooth" }); });
    if (next) next.addEventListener("click", function () { board.scrollBy({ left: step(), behavior: "smooth" }); });
  })();

  /* Embed info: safe YouTube/Vimeo -> nocookie/player embed URL +
     facade thumbnail. YouTube thumb from video ID; Vimeo has no
     thumbnail without oEmbed, so facade falls back to cover CMS or
     the aurora gradient (honest, no invented image). */
  function embedInfo(value) {
    try {
      var u = new URL(String(value || ""));
      if (u.protocol !== "https:") return null;
      var host = u.hostname.toLowerCase(), id = "", m = null;
      if (host === "youtu.be") id = u.pathname.split("/").filter(Boolean)[0] || "";
      else if (["youtube.com", "www.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].indexOf(host) > -1) {
        if (u.pathname === "/watch") id = u.searchParams.get("v") || "";
        else { m = u.pathname.match(/^\/(?:embed|shorts)\/([A-Za-z0-9_-]+)/); id = m ? m[1] : ""; }
      } else if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].indexOf(host) > -1) {
        id = u.pathname.split("/").filter(Boolean).pop() || "";
        return /^\d+$/.test(id)
          ? { src: "https://player.vimeo.com/video/" + id, thumb: "", provider: "vimeo" } : null;
      } else return null;
      if (!/^[A-Za-z0-9_-]+$/.test(id)) return null;
      return {
        src: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) +
          "?rel=0&playsinline=1&iv_load_policy=3",
        thumb: "https://i.ytimg.com/vi/" + encodeURIComponent(id) + "/hqdefault.jpg",
        provider: "youtube"
      };
    } catch (e) { return null; }
  }
  function embedUrl(value) { var i = embedInfo(value); return i ? i.src : ""; }
  function thumbOf(work) {
    if (work.cover) return work.cover;
    var i = embedInfo(work.video);
    return i ? i.thumb : "";
  }
  /* ---------- Works Dream Setlist (owner 2026-12-16, Konsep B) ----------
     Editorial track list by category chapter + persistent sticky
     stage, from CMS data only: generic titles shown as-is, empty
     credit/duration/description hidden, nothing invented. Facade
     thumbnail first; exactly one iframe loads on play. Embed-only
     rule preserved (owner 2026-12-14): a work without a valid
     YouTube/Vimeo embed stays hidden until an embed is added in
     the CMS — a cover-only row would have a dead play button.
     Service/artist filters + hash preserved; filter FLIP animates
     rows/chapters and never reloads a playing iframe (stage DOM
     lives outside the re-rendered list). Home Selected untouched. */
  var AURORA = {
    "bgm": ["#ff7ac3", "#9d7bff"], "sound alerts": ["#7ac7ff", "#ff7ac3"],
    "stinger": ["#ffd27a", "#ff7ac3"], "og song": ["#9d7bff", "#7ac7ff"],
    "lore music": ["#b48cff", "#ff9ed2"], "podcast": ["#7affc7", "#7ac7ff"]
  };
  var AURORA_FALLBACK = [["#ff7ac3", "#9d7bff"], ["#7ac7ff", "#b48cff"],
    ["#ffd27a", "#ff7ac3"], ["#7affc7", "#7ac7ff"]];
  var setlist = { works: [], visible: [], activeId: "", playingId: "",
    thumb: null, lastHover: 0, spy: null, inBand: null, anims: [], bound: false };
  function reducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function finePointer() {
    return window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches;
  }
  function workById(id) {
    return setlist.visible.filter(function (w) { return String(w.id) === String(id); })[0] ||
      setlist.works.filter(function (w) { return String(w.id) === String(id); })[0] || null;
  }
  function markActive() {
    $$(".setlist-track").forEach(function (el) {
      var on = el.dataset.workId === setlist.activeId;
      el.classList.toggle("active", on);
      el.classList.toggle("playing", el.dataset.workId === setlist.playingId);
      if (on) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current");
    });
    var list = $("[data-catalog]");
    if (list) list.classList.toggle("has-active", !!setlist.activeId);
  }
  function stopPlayer() {
    var stage = $(".setlist-stage");
    if (stage) { var f = stage.querySelector("iframe"); if (f) f.remove(); }
    setlist.playingId = "";
    var play = $(".setlist-play"), stop = $(".setlist-stop");
    if (play) play.hidden = false;
    if (stop) stop.hidden = true;
    markActive();
  }
  function activate(work, force) {
    if (!work) return;
    var id = String(work.id), changed = id !== setlist.activeId;
    setlist.activeId = id;
    if (setlist.playingId && setlist.playingId !== id) stopPlayer();
    var title = $(".setlist-stage-title"), meta = $(".setlist-stage-meta-line"),
      cat = $(".setlist-stage-cat"), desc = $(".setlist-stage-desc"),
      count = $(".setlist-stage-count"), ruler = $(".setlist-ruler i"),
      live = $(".setlist-live"), play = $(".setlist-play"), aurora = $(".setlist-aurora");
    if (title) title.textContent = work.title;
    var metaParts = [];
    if (work.featured) metaParts.push("★ FEATURED");
    if (creditLine(work)) metaParts.push(creditLine(work));
    if (work.duration) metaParts.push(work.duration);
    if (meta) meta.textContent = metaParts.join(" · ");
    if (cat) cat.textContent = work.catName.toUpperCase();
    if (desc) { desc.textContent = work.desc || ""; desc.hidden = !work.desc; }
    var pos = setlist.visible.indexOf(work);
    /* playing track filtered out: stage persists, count says so
       instead of a position it no longer has */
    if (count) count.textContent = pos >= 0
      ? "TRACK " + (pos + 1) + " / " + setlist.visible.length
      : (setlist.playingId === id ? "NOW PLAYING" : "");
    if (ruler) ruler.style.width = (pos >= 0 && setlist.visible.length
      ? ((pos + 1) / setlist.visible.length * 100)
      : (setlist.playingId === id ? 100 : 0)) + "%";
    if (live && changed) live.textContent = work.title + ", " + work.catName;
    if (play) {
      play.setAttribute("aria-label", "Play " + work.title);
      play.hidden = setlist.playingId === id;
    }
    if (aurora) {
      var pal = AURORA[work.catName.toLowerCase()] ||
        AURORA_FALLBACK[Math.abs(pos) % AURORA_FALLBACK.length];
      aurora.style.setProperty("--aur", pal[0]);
      aurora.style.setProperty("--aur2", pal[1]);
    }
    /* facade crossfade: two stacked imgs, back loads then swaps.
       Never while this track is playing: the iframe covers the
       facade and must not be disturbed by a filter re-render. */
    var thumb = thumbOf(work);
    if (setlist.playingId !== id && (thumb !== setlist.thumb || force)) {
      setlist.thumb = thumb;
      var imgs = $$(".setlist-facade");
      if (imgs.length === 2) {
        var front = imgs.filter(function (i) { return !i.classList.contains("is-next"); })[0] || imgs[0];
        var back = imgs.filter(function (i) { return i !== front; })[0];
        var swap = function () {
          back.classList.remove("is-next"); front.classList.add("is-next");
        };
        if (!thumb) {
          imgs.forEach(function (i) { i.removeAttribute("src"); i.style.opacity = "0"; });
        } else {
          back.style.opacity = "";
          back.onerror = function () { back.style.opacity = "0"; };
          back.onload = function () { back.style.opacity = ""; swap(); };
          back.src = thumb;
          if (reducedMotion()) swap();
          else setTimeout(function () { if (back.classList.contains("is-next")) swap(); }, 400);
        }
      }
    }
    markActive();
  }
  function playActive() {
    var work = workById(setlist.activeId);
    if (!work) return;
    var info = embedInfo(work.video), stage = $(".setlist-stage");
    if (!info || !stage) return;
    var old = stage.querySelector("iframe");
    if (old) old.remove();
    var f = document.createElement("iframe");
    f.src = info.src + (info.src.indexOf("?") > -1 ? "&" : "?") + "autoplay=1";
    f.title = "Video preview of " + work.title;
    f.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture");
    f.setAttribute("allowfullscreen", "");
    f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    stage.appendChild(f);
    setlist.playingId = String(work.id);
    var play = $(".setlist-play"), stop = $(".setlist-stop");
    if (play) play.hidden = true;
    if (stop) stop.hidden = false;
    markActive();
    f.focus({ preventScroll: true });
  }
  function bindSetlist() {
    if (setlist.bound) return;
    setlist.bound = true;
    var box = $("[data-catalog]"), layout = $("#worksSetlist");
    if (!box || !layout) return;
    var rowOf = function (e) {
      return e.target.closest ? e.target.closest(".setlist-track") : null;
    };
    /* While a track plays, hover/focus preview is locked to it:
       crossing other rows on the way to the filter chips must not
       activate them (activate() stops the player). Explicit row
       click / arrow keys still switch and stop, as before. */
    var previewLocked = function (row) {
      return setlist.playingId && row.dataset.workId !== setlist.playingId;
    };
    box.addEventListener("mouseover", function (e) {
      var row = rowOf(e);
      if (!row || previewLocked(row) ||
          (e.relatedTarget && row.contains(e.relatedTarget))) return;
      setlist.lastHover = Date.now();
      activate(workById(row.dataset.workId));
    });
    box.addEventListener("focusin", function (e) {
      var row = rowOf(e);
      if (row && !previewLocked(row)) activate(workById(row.dataset.workId));
    });
    box.addEventListener("click", function (e) {
      var row = rowOf(e);
      if (!row) return;
      activate(workById(row.dataset.workId));
      if (window.innerWidth <= 900) {
        var wrap = $(".setlist-stage-wrap");
        if (wrap) wrap.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      }
    });
    box.addEventListener("keydown", function (e) {
      var row = rowOf(e);
      if (!row) return;
      var rows = $$(".setlist-track", box), i = rows.indexOf(row), next = null;
      if (e.key === "ArrowDown") next = rows[i + 1];
      else if (e.key === "ArrowUp") next = rows[i - 1];
      else if (e.key === "Home") next = rows[0];
      else if (e.key === "End") next = rows[rows.length - 1];
      if (next) {
        e.preventDefault();
        activate(workById(next.dataset.workId));
        next.focus();
      }
    });
    /* floating cover follows cursor, desktop fine-pointer only */
    var floatBox = $(".setlist-float");
    box.addEventListener("mousemove", function (e) {
      if (!floatBox) return;
      var row = rowOf(e);
      var work = row ? workById(row.dataset.workId) : null;
      var thumb = work ? thumbOf(work) : "";
      if (!finePointer() || reducedMotion() || window.innerWidth <= 900 || !thumb ||
          (row && previewLocked(row))) {
        floatBox.classList.remove("on"); return;
      }
      var img = floatBox.querySelector("img");
      if (img && img.getAttribute("src") !== thumb) img.src = thumb;
      floatBox.style.transform = "translate(" + e.clientX + "px," + e.clientY +
        "px) translate(-50%,-118%) rotate(-3deg)";
      floatBox.classList.add("on");
    });
    box.addEventListener("mouseleave", function () {
      if (floatBox) floatBox.classList.remove("on");
    });
    addEventListener("scroll", function () {
      if (floatBox) floatBox.classList.remove("on");
    }, { passive: true });
    var play = $(".setlist-play"), stop = $(".setlist-stop");
    if (play) play.addEventListener("click", playActive);
    if (stop) stop.addEventListener("click", function () {
      stopPlayer();
      var row = $('.setlist-track[data-work-id="' + setlist.activeId + '"]');
      if (row) row.focus({ preventScroll: true });
    });
  }
  function observeSpy(box) {
    if (setlist.spy) setlist.spy.disconnect();
    setlist.inBand = new Set();
    if (!("IntersectionObserver" in window)) return;
    setlist.spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) setlist.inBand.add(en.target);
        else setlist.inBand.delete(en.target);
      });
      if (reducedMotion() || setlist.playingId || !setlist.inBand.size) return;
      if (Date.now() - setlist.lastHover <= 1000) return;
      if (finePointer() && box.matches(":hover")) return;
      var mid = window.innerHeight / 2, best = null, bd = Infinity;
      setlist.inBand.forEach(function (el) {
        var r = el.getBoundingClientRect();
        var d = Math.abs(r.top + r.height / 2 - mid);
        if (d < bd) { bd = d; best = el; }
      });
      if (best) activate(workById(best.dataset.workId));
    }, { rootMargin: "-42% 0px -42% 0px" });
    $$(".setlist-track", box).forEach(function (el) { setlist.spy.observe(el); });
  }
  function trackRow(w, n) {
    var meta = creditLine(w);
    return '<button class="setlist-track" type="button" data-work-id="' + esc(w.id) +
      '" data-flip-key="work:' + esc(w.id) + '" aria-label="' +
      esc(w.title + ", " + w.catName + (w.featured ? ", featured" : "")) + '">' +
      '<span class="setlist-no">' + ("0" + n).slice(-2) +
      (w.featured ? ' <span class="setlist-star" aria-hidden="true">★</span>' : "") + "</span>" +
      '<span class="setlist-main"><span class="setlist-ttl">' + esc(w.title) + "</span>" +
      (meta ? '<span class="setlist-meta">' + esc(meta) + "</span>" : "") + "</span>" +
      '<span class="setlist-side">' +
      (w.duration ? '<span class="setlist-dur">' + esc(w.duration) + "</span>" : "") +
      '<span class="setlist-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span></span></button>';
  }
  /* Hidden filter bottom sheet (owner 2026-12-17): closed bar with
     active chips + count; service/artist options in a sheet at
     every viewport. Counts come from the embed-only works list, so
     an option never promises a work the setlist cannot show. */
  var filterSheet = { open: false, bound: false, timer: 0 };
  function setFilterSheet(open, focusReturn) {
    var btn = $("#worksFilterBtn"), sheet = $("#worksFilterSheet"),
      scrim = $("#worksFilterScrim");
    if (!btn || !sheet || !scrim) return;
    filterSheet.open = open;
    btn.setAttribute("aria-expanded", String(open));
    clearTimeout(filterSheet.timer);
    if (open) {
      sheet.hidden = false; scrim.hidden = false;
      sheet.removeAttribute("inert");
      document.body.style.overflow = "hidden";
      requestAnimationFrame(function () {
        if (!filterSheet.open) return;
        sheet.classList.add("open"); scrim.classList.add("open");
        var first = sheet.querySelector(".works-filter-opt.on") ||
          sheet.querySelector("button");
        if (first) first.focus({ preventScroll: true });
      });
    } else {
      sheet.classList.remove("open"); scrim.classList.remove("open");
      sheet.setAttribute("inert", "");
      document.body.style.overflow = "";
      if (focusReturn !== false) btn.focus({ preventScroll: true });
      filterSheet.timer = setTimeout(function () {
        if (!filterSheet.open) { sheet.hidden = true; scrim.hidden = true; }
      }, reducedMotion() ? 0 : 460);
    }
  }
  function bindFilterSheet() {
    if (filterSheet.bound) return;
    var btn = $("#worksFilterBtn"), scrim = $("#worksFilterScrim");
    if (!btn || !scrim) return;
    filterSheet.bound = true;
    btn.addEventListener("click", function () {
      setFilterSheet(!filterSheet.open);
    });
    scrim.addEventListener("click", function () { setFilterSheet(false); });
    document.addEventListener("keydown", function (e) {
      if (!filterSheet.open) return;
      if (e.key === "Escape") { setFilterSheet(false); return; }
      if (e.key !== "Tab") return;
      var sheet = $("#worksFilterSheet");
      var els = $$("button:not([disabled])", sheet);
      if (!els.length) return;
      var first = els[0], last = els[els.length - 1];
      if (e.shiftKey && (document.activeElement === first ||
          !sheet.contains(document.activeElement))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && (document.activeElement === last ||
          !sheet.contains(document.activeElement))) {
        e.preventDefault(); first.focus();
      }
    });
    /* leaving Works closes the sheet without stealing focus back
       to a now-hidden filter button */
    addEventListener("hashchange", function () {
      if (filterSheet.open) setFilterSheet(false, false);
    });
  }
  function renderFilters(cats, prods, works) {
    bindFilterSheet();
    works = works || [];
    var countFor = function (service, creator) {
      return works.filter(function (w) {
        if (service && String(w.catId) !== service) return false;
        if (creator && !w.credits.some(function (c) {
          return String(c.id) === creator;
        })) return false;
        return true;
      }).length;
    };
    var visibleCount = countFor(filters.service, filters.creator);
    var opt = function (attr, id, name, count, on) {
      return '<button class="works-filter-opt' + (on ? " on" : "") +
        '" type="button" ' + attr + '="' + esc(id) + '" aria-pressed="' +
        String(!!on) + '">' + esc(name) +
        '<span class="n">' + count + "</span></button>";
    };
    var svcBox = $("#portfolioServiceFilters .portfolio-filter-links");
    var artBox = $("#portfolioArtistFilters .portfolio-filter-links");
    if (svcBox) {
      svcBox.innerHTML =
        opt("data-filter-service", "", "All services",
          countFor("", filters.creator), !filters.service) +
        cats.map(function (c) {
          return opt("data-filter-service", c.id, c.name,
            countFor(String(c.id), filters.creator),
            filters.service === String(c.id));
        }).join("");
    }
    if (artBox) {
      artBox.innerHTML =
        opt("data-filter-creator", "", "All artists",
          countFor(filters.service, ""), !filters.creator) +
        prods.map(function (p) {
          return opt("data-filter-creator", p.id, p.name,
            countFor(filters.service, String(p.id)),
            filters.creator === String(p.id));
        }).join("");
    }
    /* closed bar: removable summary chips + badge + clear + count */
    var active = [];
    if (filters.service) {
      var svc = cats.filter(function (c) {
        return String(c.id) === filters.service;
      })[0];
      active.push(["service", svc ? svc.name : filters.service]);
    }
    if (filters.creator) {
      var who = prods.filter(function (p) {
        return String(p.id) === filters.creator;
      })[0];
      active.push(["creator", who ? who.name : filters.creator]);
    }
    var chipsBox = $("#worksActiveChips");
    if (chipsBox) {
      chipsBox.innerHTML = active.map(function (a) {
        return '<button class="works-active-chip" type="button" data-clear-filter="' +
          a[0] + '" aria-label="Remove ' + esc(a[1]) + ' filter">' + esc(a[1]) +
          '<span class="x" aria-hidden="true">✕</span></button>';
      }).join("");
    }
    var badge = $("#worksFilterBadge");
    if (badge) {
      badge.textContent = String(active.length);
      badge.hidden = !active.length;
    }
    var clearBtn = $("#worksClearFilters");
    if (clearBtn) clearBtn.hidden = !active.length;
    var count = $("#worksFilterCount");
    if (count) {
      count.textContent = visibleCount + " of " + works.length +
        (works.length === 1 ? " work" : " works");
    }
    var showBtn = $("[data-filter-show]");
    if (showBtn) {
      showBtn.textContent = "Show " + visibleCount +
        (visibleCount === 1 ? " work" : " works");
    }
  }
  /* Filter FLIP: rows/chapters persist by key and glide from their
     old rect (450ms expo), entering ones fade+rise stagger 70ms.
     The stage (and any playing iframe) is outside the list and is
     never re-created. Reduced motion / no WAAPI: instant. */
  function captureFlip(box) {
    var map = {};
    $$("[data-flip-key]", box).forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.width && r.height) map[el.dataset.flipKey] = r;
    });
    setlist.anims.forEach(function (a) { try { a.cancel(); } catch (e) {} });
    setlist.anims = [];
    return map;
  }
  function playFlip(box, first) {
    var enter = 0;
    $$("[data-flip-key]", box).forEach(function (el) {
      var last = el.getBoundingClientRect();
      if (!last.width || !last.height) return;
      var prev = first[el.dataset.flipKey], anim = null;
      var host = el.closest ? el.closest(".setlist-chapter") : null;
      if (host && host !== el && !!prev === !!first[host.dataset.flipKey]) return;
      if (prev) {
        var dx = prev.left - last.left, dy = prev.top - last.top;
        if (!dx && !dy) return;
        anim = el.animate([
          { transform: "translate(" + dx + "px," + dy + "px)", opacity: .55 },
          { transform: "none", opacity: 1 }
        ], { duration: 450, easing: "cubic-bezier(.16,1,.3,1)" });
      } else {
        anim = el.animate([
          { transform: "translateY(14px)", opacity: 0 },
          { transform: "none", opacity: 1 }
        ], { duration: 450, delay: Math.min(enter++, 6) * 70,
             easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
      }
      if (anim) setlist.anims.push(anim);
    });
  }
  function renderCatalog(works, animate) {
    var box = $("[data-catalog]"); if (!box) return;
    bindSetlist();
    var canFlip = animate && !reducedMotion() && box.animate &&
      box.querySelector("[data-flip-key]");
    var first = canFlip ? captureFlip(box) : null;
    var active = document.activeElement;
    var escSel = function (v) {
      return window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/"/g, "");
    };
    var focusSel = active && active.hasAttribute && active.hasAttribute("data-filter-service")
      ? '[data-filter-service="' + escSel(active.dataset.filterService) + '"]'
      : active && active.hasAttribute && active.hasAttribute("data-filter-creator")
        ? '[data-filter-creator="' + escSel(active.dataset.filterCreator) + '"]' : "";
    renderCatalogNow(works);
    if (first) playFlip(box, first);
    if (focusSel) {
      var chip = $(focusSel);
      if (chip) chip.focus({ preventScroll: true });
    }
  }
  function renderCatalogNow(worksAll) {
    var box = $("[data-catalog]"); if (!box) return;
    /* embed-only preserved: non-embed works hidden until CMS embed */
    var works = worksAll.filter(function (w) { return !!embedUrl(w.video); });
    setlist.works = works;
    var cats = categories(), prods = producers();
    renderFilters(cats, prods, works);
    var label = $("#worksCollectionsLabel");
    if (label && cats.length) {
      label.textContent = "01–" + ("0" + cats.length).slice(-2) + " / COLLECTIONS";
    }
    var visible = works.filter(function (w) {
      if (filters.service && String(w.catId) !== filters.service) return false;
      if (filters.creator && !w.credits.some(function (c) { return String(c.id) === filters.creator; })) return false;
      return true;
    });
    setlist.visible = visible;
    var emptyBox = $("#portfolioProducerEmpty");
    if (emptyBox) {
      var showEmpty = !visible.length && (filters.service || filters.creator);
      emptyBox.hidden = !showEmpty;
      if (showEmpty) {
        var who = prods.filter(function (p) { return String(p.id) === filters.creator; })[0];
        $("#portfolioProducerEmptyTitle").textContent = who ? "No works credited to " + who.name + " yet." : "No works match this filter yet.";
        $("#portfolioProducerEmptyText").textContent = "Credits will appear here as new works are released.";
      }
    }
    var stageWrap = $(".setlist-stage-wrap");
    /* A playing stage is persistent across filtering, even when the
       filter excludes the playing track or matches nothing: the
       iframe node/src are never touched by a filter re-render.
       Only explicit stop / row click / arrow switch ends playback. */
    var playingWork = setlist.playingId ? workById(setlist.playingId) : null;
    if (!works.length || !visible.length) {
      if (!playingWork) {
        stopPlayer();
        setlist.activeId = "";
        if (stageWrap) stageWrap.hidden = true;
      } else if (stageWrap) stageWrap.hidden = false;
      box.innerHTML = !works.length
        ? '<p class="wempty">The catalogue is being updated. Check back soon, or <a href="#commission-request" data-drawer-open>commission the first frame</a>.</p>'
        : '<p class="wempty">No works match this filter yet.</p>';
      if (playingWork) activate(playingWork, true);
      observeSpy(box);
      return;
    }
    if (stageWrap) stageWrap.hidden = false;
    var n = 0, chapters = [];
    function chapter(title, note, num, inCat, key) {
      if (!inCat.length) return;
      chapters.push('<section class="setlist-chapter" data-flip-key="group:' + esc(key) + '">' +
        '<h3 class="setlist-chapter-title"><span class="setlist-chapter-no">' + num + "</span> " +
        esc(title) + "</h3>" +
        '<p class="setlist-chapter-note">' +
        esc([note, inCat.length + (inCat.length > 1 ? " tracks" : " track")]
          .filter(Boolean).join(" · ").toUpperCase()) + "</p>" +
        inCat.map(function (w) { return trackRow(w, ++n); }).join("") + "</section>");
    }
    cats.forEach(function (cat, i) {
      chapter(cat.name, CHAPTER_NOTES[cat.name.toLowerCase()] || "",
        ("0" + (i + 1)).slice(-2),
        visible.filter(function (w) { return String(w.catId) === String(cat.id); }), cat.id);
    });
    var known = {}; cats.forEach(function (c) { known[String(c.id)] = true; });
    chapter("More Works", "", "✦",
      visible.filter(function (w) { return !known[String(w.catId)]; }), "more");
    box.innerHTML = chapters.join("");
    /* active: a playing track always keeps the stage (visible or
       filtered out); otherwise keep current if still visible, else
       featured, else first. */
    var keep = visible.filter(function (w) { return String(w.id) === setlist.activeId; })[0];
    var next = playingWork || keep ||
      visible.filter(function (w) { return w.featured; })[0] || visible[0];
    activate(next, true);
    observeSpy(box);
  }
  function applyHashFilters() {
    var raw = (location.hash || "").slice(1);
    var q = raw.indexOf("?");
    var params = new URLSearchParams(q >= 0 ? raw.slice(q + 1) : "");
    filters.service = params.get("service") || "";
    filters.creator = params.get("creator") || "";
  }
  window.perivelleApplyProducerFilter = function () {
    applyHashFilters();
    if (settings || cms) renderCatalog(unifiedWorks());
  };
  function applyFilters() {
    var params = new URLSearchParams();
    if (filters.service) params.set("service", filters.service);
    if (filters.creator) params.set("creator", filters.creator);
    history.pushState(null, "", "#portfolio" +
      (params.toString() ? "?" + params.toString() : ""));
    renderCatalog(unifiedWorks(), true);
  }
  document.addEventListener("click", function (e) {
    var closest = function (sel) {
      return e.target.closest ? e.target.closest(sel) : null;
    };
    if (closest("[data-filter-show],[data-filter-close]")) {
      setFilterSheet(false);
      return;
    }
    if (closest("[data-filter-reset]")) {
      filters.service = ""; filters.creator = "";
      applyFilters();
      return;
    }
    var removeChip = closest("[data-clear-filter]");
    if (removeChip) {
      if (removeChip.dataset.clearFilter === "service") filters.service = "";
      if (removeChip.dataset.clearFilter === "creator") filters.creator = "";
      applyFilters();
      var btn = $("#worksFilterBtn");
      if (btn) btn.focus({ preventScroll: true });
      return;
    }
    if (closest("[data-clear-filters]") || closest("#worksClearFilters")) {
      filters.service = ""; filters.creator = "";
      applyFilters();
      var filterBtn = $("#worksFilterBtn");
      if (filterBtn && !filterSheet.open) {
        filterBtn.focus({ preventScroll: true });
      }
      return;
    }
    var chip = closest("[data-filter-service],[data-filter-creator]");
    if (!chip) return;
    if (chip.hasAttribute("data-filter-service")) filters.service = chip.dataset.filterService;
    if (chip.hasAttribute("data-filter-creator")) filters.creator = chip.dataset.filterCreator;
    applyFilters();
  });

  /* ---------- services cards decoration (CMS cards from public-cms.js) ----------
     Revision batch item 8 (owner 2026-12-14: Services tab must look
     professional, and not plain; addendum 10:41: the sticky-stack
     card animation stays). Every card is normalised to one
     composition, spectrum motif, name, summary, deliverables
     checklist, delivery/revision meta, structured price, actions , 
     whether it came from the CMS or the static fallback. */
  function orderTypeFor(name) {
    var n = clean(name).toLowerCase();
    if (/bundle/.test(n)) return "VTuber Debut Bundle";
    if (/alert|stinger|jingle/.test(n)) return "Sound Alerts & Stinger";
    if (/cover/.test(n)) return "Instrumental Cover Remake";
    if (/lore|cinematic/.test(n)) return "Lore / Cinematic Music";
    if (/original|og song|song/.test(n)) return "OG Song Instrumental";
    if (/bgm|background/.test(n)) return "Custom BGM Loop";
    return "Other custom audio";
  }
  /* site-enhancements.js (live-original, loads after this file) injects a
     legacy a.service-request into the first static service cards, with a
     preselect order that no longer matches card order. Every card already
     carries its own correctly-preselected drawer CTA, so the legacy link
     is always a duplicate here, remove it in every path (CMS success
     already removed it via public-cms.js; total/partial failure did not). */
  function stripLegacyServiceRequests() {
    $$("[data-services-grid] a.service-request").forEach(function (a) { a.remove(); });
  }
  /* deferred scripts all run before DOMContentLoaded, so this also catches
     injection that lands after decorateServices() has already run */
  document.addEventListener("DOMContentLoaded", stripLegacyServiceRequests);

  /* flowing wave motif (owner 2026-12-14: spectrum bars + serif name
     "terlalu kaku"), smooth layered SVG waveform per service family,
     ethereal blue-violet-pink gradient, gentle drift in CSS */
  var WAVE_PATHS = {"gentle": {"main": "M-24,28 C-18.3,27.3 -1.3,25.7 10,24 C21.3,22.3 32.7,18.3 44,18 C55.3,17.7 66.7,22.7 78,22 C89.3,21.3 100.7,14.3 112,14 C123.3,13.7 134.7,18.0 146,20 C157.3,22.0 168.7,26.3 180,26 C191.3,25.7 202.7,20.3 214,18 C225.3,15.7 236.7,11.8 248,12 C259.3,12.2 270.7,16.8 282,19 C293.3,21.2 304.7,24.7 316,25 C327.3,25.3 338.7,20.7 350,21 C361.3,21.3 378.3,26.0 384,27", "echo": "M-24,30.8 C-18.3,30.2 -1.3,27.7 10,27.5 C21.3,27.3 32.7,30.1 44,29.7 C55.3,29.3 66.7,25.5 78,25.3 C89.3,25.1 100.7,27.5 112,28.6 C123.3,29.7 134.7,32.1 146,31.9 C157.3,31.7 168.7,28.8 180,27.5 C191.3,26.2 202.7,24.1 214,24.2 C225.3,24.3 236.7,26.9 248,28.1 C259.3,29.3 270.7,31.2 282,31.4 C293.3,31.6 304.7,28.9 316,29.1 C327.3,29.3 338.7,31.9 350,32.5 C361.3,33.1 378.3,32.9 384,33.0", "fill": "M-24,28 C-18.3,27.3 -1.3,25.7 10,24 C21.3,22.3 32.7,18.3 44,18 C55.3,17.7 66.7,22.7 78,22 C89.3,21.3 100.7,14.3 112,14 C123.3,13.7 134.7,18.0 146,20 C157.3,22.0 168.7,26.3 180,26 C191.3,25.7 202.7,20.3 214,18 C225.3,15.7 236.7,11.8 248,12 C259.3,12.2 270.7,16.8 282,19 C293.3,21.2 304.7,24.7 316,25 C327.3,25.3 338.7,20.7 350,21 C361.3,21.3 378.3,26.0 384,27 L384,56 L-24,56 Z", "dots": [[44, 18], [112, 14], [248, 12]]}, "lively": {"main": "M-24,28 C-18.3,26.0 -1.3,15.0 10,16 C21.3,17.0 32.7,35.0 44,34 C55.3,33.0 66.7,9.3 78,10 C89.3,10.7 100.7,36.7 112,38 C123.3,39.3 134.7,19.3 146,18 C157.3,16.7 168.7,31.7 180,30 C191.3,28.3 202.7,7.0 214,8 C225.3,9.0 236.7,34.0 248,36 C259.3,38.0 270.7,20.7 282,20 C293.3,19.3 304.7,32.8 316,32 C327.3,31.2 338.7,15.7 350,15 C361.3,14.3 378.3,25.8 384,28", "echo": "M-24,26.4 C-18.3,28.0 -1.3,36.8 10,36.3 C21.3,35.8 32.7,22.7 44,23.1 C55.3,23.5 66.7,37.8 78,38.5 C89.3,39.2 100.7,28.2 112,27.5 C123.3,26.8 134.7,35.0 146,34.1 C157.3,33.2 168.7,21.4 180,22.0 C191.3,22.6 202.7,36.3 214,37.4 C225.3,38.5 236.7,29.0 248,28.6 C259.3,28.2 270.7,35.7 282,35.2 C293.3,34.8 304.7,26.3 316,25.9 C327.3,25.5 338.7,31.8 350,33.0 C361.3,34.2 378.3,33.0 384,33.0", "fill": "M-24,28 C-18.3,26.0 -1.3,15.0 10,16 C21.3,17.0 32.7,35.0 44,34 C55.3,33.0 66.7,9.3 78,10 C89.3,10.7 100.7,36.7 112,38 C123.3,39.3 134.7,19.3 146,18 C157.3,16.7 168.7,31.7 180,30 C191.3,28.3 202.7,7.0 214,8 C225.3,9.0 236.7,34.0 248,36 C259.3,38.0 270.7,20.7 282,20 C293.3,19.3 304.7,32.8 316,32 C327.3,31.2 338.7,15.7 350,15 C361.3,14.3 378.3,25.8 384,28 L384,56 L-24,56 Z", "dots": [[78, 10], [214, 8], [350, 15]]}, "deep": {"main": "M-24,28 C-18.3,26.7 -1.3,23.0 10,20 C21.3,17.0 32.7,10.7 44,10 C55.3,9.3 66.7,13.0 78,16 C89.3,19.0 100.7,24.0 112,28 C123.3,32.0 134.7,37.0 146,40 C157.3,43.0 168.7,46.3 180,46 C191.3,45.7 202.7,41.3 214,38 C225.3,34.7 236.7,30.0 248,26 C259.3,22.0 270.7,16.7 282,14 C293.3,11.3 304.7,9.0 316,10 C327.3,11.0 338.7,17.0 350,20 C361.3,23.0 378.3,26.7 384,28", "echo": "M-24,28.6 C-18.3,27.7 -1.3,23.5 10,23.1 C21.3,22.7 32.7,24.8 44,26.4 C55.3,28.0 66.7,30.8 78,33.0 C89.3,35.2 100.7,38.0 112,39.6 C123.3,41.2 134.7,43.1 146,42.9 C157.3,42.7 168.7,40.3 180,38.5 C191.3,36.7 202.7,34.1 214,31.9 C225.3,29.7 236.7,26.8 248,25.3 C259.3,23.8 270.7,22.6 282,23.1 C293.3,23.7 304.7,27.0 316,28.6 C327.3,30.2 338.7,32.3 350,33.0 C361.3,33.7 378.3,33.0 384,33.0", "fill": "M-24,28 C-18.3,26.7 -1.3,23.0 10,20 C21.3,17.0 32.7,10.7 44,10 C55.3,9.3 66.7,13.0 78,16 C89.3,19.0 100.7,24.0 112,28 C123.3,32.0 134.7,37.0 146,40 C157.3,43.0 168.7,46.3 180,46 C191.3,45.7 202.7,41.3 214,38 C225.3,34.7 236.7,30.0 248,26 C259.3,22.0 270.7,16.7 282,14 C293.3,11.3 304.7,9.0 316,10 C327.3,11.0 338.7,17.0 350,20 C361.3,23.0 378.3,26.7 384,28 L384,56 L-24,56 Z", "dots": [[44, 10], [180, 46], [316, 10]]}, "melodic": {"main": "M-24,28 C-18.3,27.0 -1.3,21.7 10,22 C21.3,22.3 32.7,31.0 44,30 C55.3,29.0 66.7,17.0 78,16 C89.3,15.0 100.7,24.7 112,24 C123.3,23.3 134.7,12.3 146,12 C157.3,11.7 168.7,18.7 180,22 C191.3,25.3 202.7,32.3 214,32 C225.3,31.7 236.7,23.0 248,20 C259.3,17.0 270.7,13.3 282,14 C293.3,14.7 304.7,21.3 316,24 C327.3,26.7 338.7,29.7 350,30 C361.3,30.3 378.3,26.7 384,26", "echo": "M-24,29.7 C-18.3,30.4 -1.3,34.6 10,34.1 C21.3,33.6 32.7,26.9 44,26.4 C55.3,25.8 66.7,31.2 78,30.8 C89.3,30.4 100.7,24.4 112,24.2 C123.3,24.0 134.7,27.9 146,29.7 C157.3,31.5 168.7,35.4 180,35.2 C191.3,35.0 202.7,30.2 214,28.6 C225.3,27.0 236.7,24.9 248,25.3 C259.3,25.7 270.7,29.3 282,30.8 C293.3,32.3 304.7,33.9 316,34.1 C327.3,34.3 338.7,32.1 350,31.9 C361.3,31.7 378.3,32.8 384,33.0", "fill": "M-24,28 C-18.3,27.0 -1.3,21.7 10,22 C21.3,22.3 32.7,31.0 44,30 C55.3,29.0 66.7,17.0 78,16 C89.3,15.0 100.7,24.7 112,24 C123.3,23.3 134.7,12.3 146,12 C157.3,11.7 168.7,18.7 180,22 C191.3,25.3 202.7,32.3 214,32 C225.3,31.7 236.7,23.0 248,20 C259.3,17.0 270.7,13.3 282,14 C293.3,14.7 304.7,21.3 316,24 C327.3,26.7 338.7,29.7 350,30 C361.3,30.3 378.3,26.7 384,26 L384,56 L-24,56 Z", "dots": [[78, 16], [146, 12], [282, 14]]}, "rich": {"main": "M-24,28 C-18.3,26.3 -1.3,17.3 10,18 C21.3,18.7 32.7,33.0 44,32 C55.3,31.0 66.7,13.0 78,12 C89.3,11.0 100.7,21.3 112,26 C123.3,30.7 134.7,41.0 146,40 C157.3,39.0 168.7,25.0 180,20 C191.3,15.0 202.7,8.3 214,10 C225.3,11.7 236.7,24.7 248,30 C259.3,35.3 270.7,43.3 282,42 C293.3,40.7 304.7,26.3 316,22 C327.3,17.7 338.7,15.0 350,16 C361.3,17.0 378.3,26.0 384,28", "echo": "M-24,27.5 C-18.3,28.8 -1.3,35.8 10,35.2 C21.3,34.7 32.7,24.8 44,24.2 C55.3,23.6 66.7,29.3 78,31.9 C89.3,34.5 100.7,40.1 112,39.6 C123.3,39.1 134.7,31.4 146,28.6 C157.3,25.9 168.7,22.2 180,23.1 C191.3,24.0 202.7,31.2 214,34.1 C225.3,37.0 236.7,41.4 248,40.7 C259.3,40.0 270.7,32.1 282,29.7 C293.3,27.3 304.7,25.8 316,26.4 C327.3,26.9 338.7,31.9 350,33.0 C361.3,34.1 378.3,33.0 384,33.0", "fill": "M-24,28 C-18.3,26.3 -1.3,17.3 10,18 C21.3,18.7 32.7,33.0 44,32 C55.3,31.0 66.7,13.0 78,12 C89.3,11.0 100.7,21.3 112,26 C123.3,30.7 134.7,41.0 146,40 C157.3,39.0 168.7,25.0 180,20 C191.3,15.0 202.7,8.3 214,10 C225.3,11.7 236.7,24.7 248,30 C259.3,35.3 270.7,43.3 282,42 C293.3,40.7 304.7,26.3 316,22 C327.3,17.7 338.7,15.0 350,16 C361.3,17.0 378.3,26.0 384,28 L384,56 L-24,56 Z", "dots": [[78, 12], [214, 10], [282, 42]]}};
  var waveUid = 0;
  function waveVariantFor(title) {
    var n = clean(title).toLowerCase();
    if (/bundle|streaming|kit/.test(n)) return "rich";
    if (/alert|stinger|jingle/.test(n)) return "lively";
    if (/lore|cinematic/.test(n)) return "deep";
    if (/song|cover|original/.test(n)) return "melodic";
    return "gentle";
  }
  function waveSvg(variant) {
    var w = WAVE_PATHS[variant] || WAVE_PATHS.gentle;
    var uid = "w" + (++waveUid);
    var dots = w.dots.map(function (d) {
      return '<circle class="wave-dot" cx="' + d[0] + '" cy="' + d[1] + '" r="3"/>';
    }).join("");
    return '<svg class="scard-wave" viewBox="0 0 360 56" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      '<defs><linearGradient id="wv' + uid + '" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#8fb8e8"/><stop offset=".45" stop-color="#b87bd8"/>' +
      '<stop offset=".78" stop-color="#ff5093"/><stop offset="1" stop-color="#ff2f7d"/></linearGradient>' +
      '<linearGradient id="wf' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ff5093" stop-opacity=".20"/>' +
      '<stop offset="1" stop-color="#6e3acc" stop-opacity="0"/></linearGradient></defs>' +
      '<path class="wave-fill" fill="url(#wf' + uid + ')" d="' + w.fill + '"/>' +
      '<path class="wave-echo" d="' + w.echo + '"/>' +
      '<path class="wave-main" stroke="url(#wv' + uid + ')" d="' + w.main + '"/>' +
      dots + "</svg>";
  }
  function decorateServices() {
    var grid = $("[data-services-grid]"); if (!grid) return;
    stripLegacyServiceRequests();
    var cmsServices = arr(settings && settings.cms_services);
    var packages = arr(settings && settings.cms_service_packages);
    var prices = arr(settings && settings.service_prices);
    $$(".service-card", grid).forEach(function (card) {
      if (card.hidden) return;
      var title = clean((card.querySelector("h3") || {}).textContent) || clean(card.dataset.serviceName);
      var isBundle = /bundle/i.test(title);
      if (isBundle) card.classList.add("bundle", "tier-feature");
      else if (/lore|cinematic/i.test(title)) card.classList.add("tier-premium");
      /* redundant numbering retires: ghost numeral + "SERVICE 0N" eyebrow
         (public-cms.js rewrites the eyebrow on every render, so remove
         it here, after that render) */
      $$(".no, p.eyebrow", card).forEach(function (el) { el.remove(); });
      /* unwrap legacy static wrappers if any survive */
      $$(".scard-main, .pr, .cta", card).forEach(function (wrap) {
        while (wrap.firstChild) wrap.parentNode.insertBefore(wrap.firstChild, wrap);
        wrap.remove();
      });
      /* wave motif: smooth flowing waveform, variant per service family;
         static fallback cards already carry the inline SVG */
      var spec = card.querySelector(".scard-spectrum");
      if (!spec) {
        spec = document.createElement("div");
        spec.className = "scard-spectrum"; spec.setAttribute("aria-hidden", "true");
        var art = card.querySelector(".service-art");
        if (art && art.nextSibling) card.insertBefore(spec, art.nextSibling);
        else card.insertBefore(spec, card.firstChild);
      }
      if (!spec.querySelector("svg")) spec.innerHTML = waveSvg(waveVariantFor(title));
      /* name accent: last word in Fraunces italic gradient against the
         grotesk name, editorial, less stiff than the all-serif name */
      var h3 = card.querySelector("h3");
      if (h3 && !h3.querySelector(".scard-name-accent")) {
        var words = clean(h3.textContent).split(" ");
        if (words.length > 1) {
          var lastWord = words.pop();
          h3.innerHTML = esc(words.join(" ")) + ' <em class="scard-name-accent">' + esc(lastWord) + "</em>";
        }
      }
      if (isBundle && !card.querySelector(".scard-badge")) {
        var badge = document.createElement("span");
        badge.className = "scard-badge"; badge.textContent = "★ BUNDLE";
        card.insertBefore(badge, card.querySelector(".scard-spectrum").nextSibling);
      }
      var svc = cmsServices.filter(function (s) { return clean(s.name) === title; })[0];
      /* deliverables checklist from CMS service/packages */
      if (svc && !card.querySelector(".deliv-list")) {
        var items = arr(svc.deliverables).map(function (d) {
          return typeof d === "string" ? d : clean(d && (d.label || d.name || d.title));
        }).filter(Boolean);
        if (!items.length) {
          items = packages.filter(function (p) { return p.service_id === svc.service_id; })
            .map(function (p) { return clean(p.name); }).filter(Boolean);
        }
        if (items.length) {
          var list = document.createElement("ul");
          list.className = "deliv-list";
          list.innerHTML = items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("");
          var summary = card.querySelector(".cms-service-summary");
          if (summary && summary.nextSibling) card.insertBefore(list, summary.nextSibling);
          else card.appendChild(list);
        }
      }
      /* delivery / revisions meta chips, only when the CMS carries them */
      if (svc && !card.querySelector(".scard-meta")) {
        var meta = [];
        if (svc.estimated_delivery_days != null)
          meta.push("DELIVERY ~" + svc.estimated_delivery_days + " DAYS");
        if (svc.included_revisions != null)
          meta.push(svc.included_revisions + (Number(svc.included_revisions) === 1 ? " REVISION" : " REVISIONS") + " INCLUDED");
        if (meta.length) {
          var metaEl = document.createElement("p");
          metaEl.className = "scard-meta";
          metaEl.innerHTML = meta.map(function (m) { return "<span>" + esc(m) + "</span>"; }).join("");
          var deliv = card.querySelector(".deliv-list");
          if (deliv && deliv.nextSibling) card.insertBefore(metaEl, deliv.nextSibling);
          else card.appendChild(metaEl);
        }
      }
      /* price fallback from service_prices when CMS services absent */
      if (!cmsServices.length && prices.length) {
        var match = prices.filter(function (p) { return clean(p.name).toLowerCase() === title.toLowerCase(); })[0];
        var priceNode0 = card.querySelector(".starting");
        if (match && match.price && priceNode0 && !priceNode0.querySelector("b"))
          priceNode0.textContent = "STARTING AT · " + match.price;
      }
      /* actions: Explore (public-cms dialog) + drawer CTA preselected.
         commission-cms.js replaces #orderType options with CMS services
         (value = service_id), so preselect by id when CMS data exists;
         static fallback cards keep live option names. */
      var explore = card.querySelector(".cms-service-details-button");
      var existingCta = card.querySelector("[data-service-cta], a[data-drawer-open]");
      if (existingCta) {
        existingCta.setAttribute("data-service-cta", "");
        existingCta.classList.add("scard-cta");
        if (svc) existingCta.dataset.service = svc.service_id;
        existingCta.textContent = "Start commission";
        existingCta.setAttribute("aria-label", "Start a commission for " + title);
      }
      if (!existingCta) {
        var cta = document.createElement("a");
        cta.className = "scard-cta";
        cta.href = "#commission-request";
        cta.setAttribute("data-drawer-open", "");
        cta.setAttribute("data-service-cta", "");
        cta.dataset.service = svc ? svc.service_id : orderTypeFor(title);
        cta.textContent = "Start commission";
        cta.setAttribute("aria-label", "Start a commission for " + title);
        card.appendChild(cta);
        existingCta = cta;
      }
      /* footer row: structured price left, actions right, pinned to the
         card bottom so every card in a row aligns */
      var foot = card.querySelector(".scard-foot");
      if (!foot) {
        foot = document.createElement("div");
        foot.className = "scard-foot";
        card.appendChild(foot);
      }
      var priceNode = card.querySelector(".starting");
      if (priceNode) {
        if (!priceNode.querySelector("b")) {
          var raw = clean(priceNode.textContent);
          var split = raw.split("·").map(clean).filter(Boolean);
          if (split.length >= 2)
            priceNode.innerHTML = "<small>" + esc(split[0]) + "</small><b>" +
              esc(split.slice(1).join(" · ")) + "</b>";
          else
            priceNode.innerHTML = "<b>" + esc(raw) + "</b>";
        }
        foot.insertBefore(priceNode, foot.firstChild);
      }
      var actions = card.querySelector(".scard-actions");
      if (!actions) {
        actions = document.createElement("div");
        actions.className = "scard-actions";
        foot.appendChild(actions);
      }
      if (explore) actions.appendChild(explore);
      actions.appendChild(existingCta);
    });
  }


  /* ---------- Home Services Album Spines M1xD3 L1 (owner-approved) ----------
     CMS name/price/use/deliverables stay dynamic; static fallback in
     index.html mirrors this markup. D3 clean tick list (no chips, no
     ellipsis: long copy is shortened at a clause/word boundary), M1
     lyric sweep paint only, cover-art rail right. Fixed 480px container
     + fixed text column, so the FAQ below never shifts. Format line is
     derived only from formats actually named in CMS copy. */
  function glanceShort(text, max) {
    var t = clean(text); if (t.length <= max) return t;
    var sentence = t.split(/(?<=[.!?])\s+/)[0];
    if (sentence.length >= 24 && sentence.length <= max) return sentence;
    var cut = t.slice(0, max);
    var clause = Math.max(cut.lastIndexOf(", "), cut.lastIndexOf("; "), cut.lastIndexOf(" — "));
    if (clause >= max * 0.55) cut = cut.slice(0, clause);
    else cut = cut.slice(0, cut.lastIndexOf(" "));
    return cut.replace(/[\s,;:—-]+$/, "") + ".";
  }
  function renderServicesGlance() {
    var box = $("[data-services-glance]"); if (!box) return;
    var cmsServices = arr(settings && settings.cms_services).slice()
      .sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); });
    if (!cmsServices.length) return; /* static fallback spines stay */
    var prices = {};
    arr(settings.service_prices).forEach(function (p) { prices[clean(p.name)] = clean(p.price); });
    var colors = ["#ff5093", "#8b5cc7", "#5b8fd6", "#d81b60", "#c94f9e", "#6e3acc"];
    var rows = cmsServices.map(function (svc, i) {
      var name = clean(svc.name); if (!name) return "";
      var rawPrice = prices[name] ||
        (svc.starting_price == null ? "" : ((svc.currency || "USD") === "USD" ? "$" : (svc.currency || "USD") + " ") + svc.starting_price);
      var price = rawPrice ? "STARTING AT \u00b7 " + rawPrice : "CONTACT FOR A QUOTE";
      var use = glanceShort(clean(svc.short_description) || clean(svc.description), 92);
      var items = arr(svc.deliverables).map(function (d) {
        return typeof d === "string" ? clean(d) : clean(d && (d.label || d.name || d.title));
      }).filter(Boolean).slice(0, 3).map(function (d) { return glanceShort(d, 78); });
      var hay = (name + " " + use + " " + items.join(" ")).toLowerCase();
      var fmt = "";
      if (/\bwav\b/.test(hay) && /\bmp3\b/.test(hay)) fmt = "WAV + MP3";
      else if (/\bwav\b/.test(hay)) fmt = "WAV";
      else if (/\bmp3\b/.test(hay)) fmt = "MP3";
      if (fmt && /seamless loop|loop-ready|loop ready/.test(hay)) fmt += " \u00b7 LOOP-READY";
      var details = (use ? '<span class="glance-use glance-sweep">' + esc(use) + "</span>" : "") +
        (items.length ? '<ul class="glance-items">' + items.map(function (d) {
          return '<li class="glance-sweep">' + esc(d) + "</li>"; }).join("") + "</ul>" : "");
      var num = String(i + 1).padStart(2, "0");
      return '<a class="glance-spine" href="#services" style="--spine-c:' + colors[i % colors.length] +
        '" aria-label="' + esc(name + ", " + price.toLowerCase() + ". View services") + '">' +
        '<span class="glance-art" aria-hidden="true"><span class="glance-disc"></span>' +
        '<span class="glance-wave"></span><span class="glance-ghost">' + num + "</span></span>" +
        '<span class="glance-spine-body">' +
        '<span class="glance-track">TRACK ' + num + ' \u00b7 PERIVELLE</span>' +
        '<span class="glance-name glance-sweep">' + esc(name) + "</span>" +
        (details ? '<span class="glance-details">' + details + "</span>" : "") +
        '<span class="glance-format">' + esc(fmt) + "</span>" +
        '<span class="glance-price">' + esc(price) + "</span></span></a>";
    }).filter(Boolean);
    if (!rows.length) return;
    box.dataset.count = String(rows.length);
    box.innerHTML = rows.join("");
  }

  /* ---------- team triptych + avatar strip ---------- */
  /* Tilt <=4deg, desktop fine-pointer only; never on touch/reduced. */
  var tiltOK = window.matchMedia("(hover:hover) and (pointer:fine) and (min-width:901px)");
  var reducedMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.addEventListener("pointermove", function (e) {
    if (!tiltOK.matches || reducedMQ.matches || e.pointerType !== "mouse") return;
    var card = e.target.closest && e.target.closest(".team-card[data-producer-id]");
    if (!card) return;
    var r = card.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    card.classList.add("tilting");
    card.style.transform = "perspective(900px) translateY(-6px) rotateX(" + (-y * 7.2).toFixed(2) +
      "deg) rotateY(" + (x * 7.2).toFixed(2) + "deg)";
  }, { passive: true });
  document.addEventListener("pointerout", function (e) {
    var card = e.target.closest && e.target.closest(".team-card[data-producer-id]");
    if (card && !(e.relatedTarget && card.contains(e.relatedTarget))) {
      card.classList.remove("tilting"); card.style.transform = "";
    }
  }, { passive: true });
  function renderTeam() {
    var prods = producers();
    var grid = $("[data-team-grid]");
    if (grid && prods.length) {
      var lede = $("[data-team-lede]");
      if (lede) lede.textContent = prods.every(function (p) { return clean(p.bio); })
        ? "Three producers, one row, equal weight. Tap a card for the full profile."
        : "Three producers, one row, equal weight. Individual profiles are being prepared, so no invented bios or scores here. Tap a card for the full profile.";
      grid.innerHTML = prods.map(function (p, idx) {
        var tags = arr(p.tags).map(clean).filter(Boolean);
        var bio = clean(p.bio), role = clean(p.role), photo = safeHttps(p.photo);
        var avatar = photo
          ? '<div class="team-avatar"><img src="' + esc(photo) + '" alt="' + esc(p.name) + ', producer portrait" loading="lazy"></div>'
          : '<div class="team-avatar"><span class="team-initial" aria-hidden="true">' +
            esc(clean(p.name).charAt(0).toUpperCase() || "?") + "</span></div>";
        return '<article class="team-card person panel' + (bio ? " has-bio" : "") +
          '" data-producer-id="' + esc(p.id) + '" tabindex="0" role="button" aria-label="Open ' + esc(p.name) + ' profile">' +
          '<div class="team-session-head" aria-hidden="true"><span>SESSION ' +
          String(idx + 1).padStart(2, "0") + ' \u00b7 PRODUCER</span><span class="tick">| | | |</span></div>' +
          avatar +
          '<div class="team-info"><h3>' + esc(p.name) + "</h3>" +
          (role ? '<p class="eyebrow role">' + esc(role.toUpperCase()) + "</p>" : "") + "</div>" +
          (tags.length ? '<p class="tags team-tags">' + tags.map(function (t) { return "<span>" + esc(t) + "</span>"; }).join(" · ") + "</p>" : "") +
          (bio ? '<p class="bio team-bio">' + esc(bio) + "</p>"
               : '<p class="team-placeholder">Profile in preparation</p>') +
          "</article>";
      }).join("");
    }
  }
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var card = e.target.closest && e.target.closest(".team-card[data-producer-id]");
    if (card && window.perivelleOpenProducerProfile) {
      e.preventDefault();
      window.perivelleOpenProducerProfile(card.dataset.producerId, card);
    }
  });

  /* ---------- freebies playlist (owner-approved Spotify grammar,
     Perivelle colours; one shared site player, no second audio) ---------- */
  var freebiesState = { items: [], filter: "all", durations: {}, peaks: {}, decoding: {}, pendingSeek: null, entered: false };
  var freebiesReduced = function () { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; };
  function freebieFmt(s) {
    if (!Number.isFinite(s) || s < 0) return "--:--";
    return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  }
  function freebieSeedBars(item) {
    var seed = 2166136261, str = String(item.id || "") + "|" + String(item.title || "") + "|" + String(item.previewUrl || "");
    for (var i = 0; i < str.length; i++) { seed ^= str.charCodeAt(i); seed = Math.imul(seed, 16777619); }
    var bars = [];
    for (var j = 0; j < 36; j++) {
      seed = Math.imul(seed ^ (seed >>> 15), 2246822519); seed ^= seed >>> 13;
      var env = 0.45 + 0.55 * Math.sin(Math.PI * (j + 1) / 37);
      bars.push(Math.round((22 + ((seed >>> 0) % 68) * env)));
    }
    return bars;
  }
  function freebieBars(item) { return freebiesState.peaks[item.key] || freebieSeedBars(item); }
  function freebieWaveHTML(item) {
    return freebieBars(item).map(function (h) { return '<i style="height:' + h + '%"></i>'; }).join("");
  }
  function freebieRow(item, idx) {
    var cover = item.cover
      ? '<img class="freebie-cover" src="' + esc(item.cover) + '" alt="" loading="lazy" width="48" height="48">'
      : '<span class="freebie-cover freebie-cover-fallback" aria-hidden="true">' + esc((item.title || "P").trim().charAt(0).toUpperCase() || "P") + "</span>";
    var meta = item.released
      ? esc(item.artist)
      : esc(item.artist) + ' · <span class="freebie-teaser">Preview available · Download opens ' + esc(formatDate(item.release_date)) + "</span>";
    return '<article class="freebie-track' + (item.latest ? " is-latest" : "") + (item.released ? "" : " is-scheduled") +
      '" data-freebie-key="' + esc(item.key) + '" data-category="' + esc(item.category) + '" style="--i:' + idx + '">' +
      '<button class="freebie-index" type="button" data-freebie-play aria-label="Play ' + esc(item.title) + '">' +
        '<span class="freebie-num">' + String(idx + 1).padStart(2, "0") + '</span>' +
        '<span class="freebie-play-icon" aria-hidden="true">▶</span>' +
        '<span class="freebie-eq" aria-hidden="true"><i></i><i></i><i></i></span></button>' +
      cover +
      '<div class="freebie-main"><b>' + esc(item.title) + (item.latest ? ' <span class="freebie-latest">LATEST</span>' : "") + "</b>" +
        "<small>" + meta + "</small>" +
        (item.description ? '<p class="freebie-desc">' + esc(item.description) + "</p>" : "") +
      "</div>" +
      '<span class="freebie-cat">' + esc(item.categoryLabel) + "</span>" +
      '<button class="freebie-wave" type="button" data-freebie-wave role="slider" aria-label="Seek in ' + esc(item.title) +
        '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="0:00">' + freebieWaveHTML(item) + "</button>" +
      '<span class="freebie-duration" data-freebie-duration>' + esc(freebieFmt(freebiesState.durations[item.key])) + "</span>" +
      (item.released
        ? '<a class="freebie-download" href="' + esc(item.downloadUrl) + '" download aria-label="Download ' + esc(item.title) + '">↓<span>Download</span></a>'
        : '<span class="freebie-download is-disabled" aria-disabled="true" title="Download opens ' + esc(formatDate(item.release_date)) + '">↓<span>Soon</span></span>') +
      (item.usage_note
        ? '<details class="freebie-usage"><summary>Usage notes</summary><p>' + esc(item.usage_note) + "</p></details>"
        : "") +
      "</article>";
  }
  function freebieItemByKey(key) {
    return freebiesState.items.filter(function (i) { return i.key === key; })[0] || null;
  }
  function freebieSyncRows() {
    var audio = $("#pvAudioElement");
    if (!audio) return;
    var src = audio.getAttribute("src") || "";
    var playing = !audio.paused && !audio.ended;
    var ratio = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.currentTime / audio.duration : 0;
    $$(".freebie-track").forEach(function (row) {
      var item = freebieItemByKey(row.dataset.freebieKey);
      var active = !!(item && src && item.previewUrl === src);
      row.classList.toggle("is-active", active);
      row.classList.toggle("is-playing", active && playing);
      var btn = row.querySelector("[data-freebie-play]");
      if (btn && item) btn.setAttribute("aria-label", (active && playing ? "Pause " : "Play ") + item.title);
      var wave = row.querySelector("[data-freebie-wave]");
      if (wave) {
        var bars = wave.children, lit = active ? Math.round(ratio * bars.length) : 0;
        for (var i = 0; i < bars.length; i++) bars[i].classList.toggle("played", i < lit);
        wave.setAttribute("aria-valuenow", String(active ? Math.round(ratio * 100) : 0));
        wave.setAttribute("aria-valuetext", active ? freebieFmt(audio.currentTime) : "0:00");
      }
      if (active && Number.isFinite(audio.duration) && audio.duration > 0 && item) {
        freebiesState.durations[item.key] = audio.duration;
        var d = row.querySelector("[data-freebie-duration]");
        if (d) d.textContent = freebieFmt(audio.duration);
      }
    });
  }
  function freebieDecodePeaks(item) {
    if (!item || freebiesState.peaks[item.key] || freebiesState.decoding[item.key]) return;
    if (!window.fetch || !(window.OfflineAudioContext || window.webkitOfflineAudioContext)) return;
    freebiesState.decoding[item.key] = true;
    fetch(item.previewUrl).then(function (r) {
      if (!r.ok) throw new Error("fetch");
      return r.arrayBuffer();
    }).then(function (buf) {
      var Ctor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      return new Ctor(1, 44100, 44100).decodeAudioData(buf);
    }).then(function (decoded) {
      var data = decoded.getChannelData(0), bars = [], per = Math.floor(data.length / 36) || 1, max = 0.0001, vals = [];
      for (var i = 0; i < 36; i++) {
        var peak = 0;
        for (var j = i * per; j < Math.min(data.length, (i + 1) * per); j += Math.max(1, Math.floor(per / 200))) {
          var v = Math.abs(data[j]); if (v > peak) peak = v;
        }
        vals.push(peak); if (peak > max) max = peak;
      }
      bars = vals.map(function (v) { return Math.max(12, Math.round(18 + 82 * Math.pow(v / max, 0.65))); });
      freebiesState.peaks[item.key] = bars;
      var row = document.querySelector('.freebie-track[data-freebie-key="' + CSS.escape(item.key) + '"]');
      var wave = row && row.querySelector("[data-freebie-wave]");
      if (wave) { wave.innerHTML = freebieWaveHTML(item); row.classList.add("has-real-peaks"); }
      freebieSyncRows();
    }).catch(function () { /* motif stays, labelled in the note */ })
      .then(function () { delete freebiesState.decoding[item.key]; });
  }
  function freebieProbeDurations() {
    var queue = freebiesState.items.filter(function (i) { return !Number.isFinite(freebiesState.durations[i.key]); });
    var next = function () {
      var item = queue.shift(); if (!item) return;
      var probe = new Audio(); probe.preload = "metadata"; probe.crossOrigin = "anonymous";
      var done = function () {
        if (Number.isFinite(probe.duration) && probe.duration > 0) {
          freebiesState.durations[item.key] = probe.duration;
          var row = document.querySelector('.freebie-track[data-freebie-key="' + CSS.escape(item.key) + '"]');
          var d = row && row.querySelector("[data-freebie-duration]");
          if (d) d.textContent = freebieFmt(probe.duration);
        }
        probe.removeAttribute("src"); next();
      };
      probe.addEventListener("loadedmetadata", done, { once: true });
      probe.addEventListener("error", done, { once: true });
      probe.src = item.previewUrl;
    };
    next(); next(); next();
  }
  function freebiePlay(item, seekRatio) {
    if (!item || !window.perivellePlayTrack) return;
    var audio = $("#pvAudioElement"), dock = $("#pvAudioDock");
    var wasActive = audio && audio.getAttribute("src") === item.previewUrl;
    if (typeof seekRatio === "number") freebiesState.pendingSeek = { key: item.key, ratio: seekRatio };
    if (!(wasActive && typeof seekRatio !== "number" && !audio.paused)) {
      /* perivellePlayTrack pauses when the same src is playing; only
         call it when we want play/resume/switch */
      if (!wasActive || audio.paused || typeof seekRatio === "number") {
        if (wasActive && !audio.paused && typeof seekRatio === "number") { /* seek only below */ }
        else window.perivellePlayTrack({ title: item.title, artist: item.artist, src: item.previewUrl, cover: item.cover });
      }
    } else {
      window.perivellePlayTrack({ title: item.title, artist: item.artist, src: item.previewUrl, cover: item.cover });
    }
    if (window.perivelleOpenAudioPlayer) window.perivelleOpenAudioPlayer();
    if (!freebiesReduced() && dock && dock.animate) {
      dock.animate([{ transform: "translateY(18px)", opacity: 0.4 }, { transform: "translateY(0)", opacity: 1 }],
        { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" });
      ["#pvAudioCover", "#pvAudioTitle", "#pvAudioArtist"].forEach(function (sel) {
        var el = $(sel);
        if (el && el.animate) el.animate(
          [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 380, easing: "cubic-bezier(.16,1,.3,1)" });
      });
    }
    freebieDecodePeaks(item);
    if (typeof seekRatio === "number" && audio && Number.isFinite(audio.duration) && audio.duration > 0 && wasActive) {
      audio.currentTime = audio.duration * seekRatio;
      freebiesState.pendingSeek = null;
    }
    setTimeout(freebieSyncRows, 60);
  }
  function freebieApplyFilter(filter, animate) {
    freebiesState.filter = filter;
    var rows = $$(".freebie-track");
    var first = {};
    if (animate && !freebiesReduced()) rows.forEach(function (r) {
      if (!r.hidden) first[r.dataset.freebieKey] = r.getBoundingClientRect();
    });
    rows.forEach(function (r) { r.hidden = filter !== "all" && r.dataset.category !== filter; });
    $$("#freebiesChips .freebies-chip").forEach(function (chip) {
      var on = chip.dataset.filter === filter;
      chip.classList.toggle("on", on);
      chip.setAttribute("aria-pressed", String(on));
    });
    if (animate && !freebiesReduced()) rows.forEach(function (r, i) {
      if (r.hidden || !r.animate) return;
      var f = first[r.dataset.freebieKey], last = r.getBoundingClientRect();
      if (f && Math.abs(f.top - last.top) < 420) {
        r.animate([{ transform: "translateY(" + (f.top - last.top) + "px)" }, { transform: "translateY(0)" }],
          { duration: 450, easing: "cubic-bezier(.16,1,.3,1)", delay: Math.min(i, 6) * 35 });
      } else if (!f) {
        r.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 420, easing: "cubic-bezier(.16,1,.3,1)", delay: Math.min(i, 6) * 45 });
      }
    });
  }
  window.perivelleRenderFreebies = function (entries) {
    var categories = { bgm: "BGM", "sound-alerts": "Sound Alerts", stinger: "Stinger" };
    var grid = $("#freebiesGrid"), chips = $("#freebiesChips"), meta = $("#freebiesMeta"), note = $("#freebiesWaveNote");
    var empty = $("#freebiesEmpty"), emptyTitle = $("#freebiesEmptyTitle"), emptyText = $("#freebiesEmptyText");
    if (!grid || !empty) return;
    var now = new Date();
    var today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    var items = arr(entries)
      .filter(function (item) { return item && item.published === true && categories[item.category] && safeHttps(item.download_url); })
      .slice()
      .sort(function (a, b) { var ar=String(a.release_date||"")<=today, br=String(b.release_date||"")<=today; if(ar!==br)return ar?-1:1; return ar?String(b.release_date||"").localeCompare(String(a.release_date||"")):String(a.release_date||"").localeCompare(String(b.release_date||"")); })
      .map(function (item, idx) {
        var downloadUrl = safeHttps(item.download_url);
        return {
          key: clean(item.id) || ("freebie-" + idx), id: item.id, title: clean(item.title) || "Untitled",
          artist: clean(item.artist) || "Perivelle Studio", category: item.category,
          categoryLabel: categories[item.category], release_date: item.release_date,
          released: String(item.release_date || "") <= today,
          description: clean(item.description), usage_note: clean(item.usage_note),
          cover: safeHttps(item.cover_url), downloadUrl: downloadUrl,
          previewUrl: safeHttps(item.preview_url) || downloadUrl, latest: false
        };
      });
    var latest = items.filter(function (i) { return i.released; })[0];
    if (latest) latest.latest = true;
    freebiesState.items = items;
    if (freebiesState.filter !== "all" && !items.some(function (i) { return i.category === freebiesState.filter; }))
      freebiesState.filter = "all";

    /* header collage from real covers only; brand icon fallback stays */
    var collage = $("#freebiesCollage");
    var covers = items.map(function (i) { return i.cover; }).filter(Boolean).slice(0, 4);
    if (collage && covers.length) {
      collage.classList.toggle("is-collage", covers.length > 1);
      collage.innerHTML = covers.map(function (src) {
        return '<img src="' + esc(src) + '" alt="" loading="lazy" width="168" height="168">';
      }).join("");
    }
    var presentCats = Object.keys(categories).filter(function (c) {
      return items.some(function (i) { return i.category === c; });
    });
    if (meta) meta.textContent = items.length
      ? items.length + (items.length === 1 ? " track" : " tracks") + " · " +
        presentCats.map(function (c) { return categories[c]; }).join(" · ") + " · Perivelle Studio"
      : "";
    if (chips) {
      chips.hidden = presentCats.length < 2;
      chips.innerHTML = '<span class="freebies-chip-pill" aria-hidden="true"></span>' +
        ["all"].concat(presentCats).map(function (c) {
          return '<button class="freebies-chip" type="button" data-filter="' + esc(c) + '" aria-pressed="false">' +
            esc(c === "all" ? "All" : categories[c]) + "</button>";
        }).join("");
      chips.onclick = function (e) {
        var chip = e.target.closest && e.target.closest(".freebies-chip");
        if (chip) freebieApplyFilter(chip.dataset.filter, true);
      };
    }
    grid.innerHTML = items.map(freebieRow).join("");
    if (note) note.hidden = !items.length;
    empty.hidden = items.length > 0;
    if (!items.length) {
      emptyTitle.textContent = "No drops yet.";
      emptyText.textContent = "The first free drop is on its way, check back soon.";
    }
    grid.onclick = function (e) {
      var row = e.target.closest && e.target.closest(".freebie-track");
      if (!row) return;
      var item = freebieItemByKey(row.dataset.freebieKey);
      if (e.target.closest("[data-freebie-play]")) { freebiePlay(item); return; }
      var wave = e.target.closest("[data-freebie-wave]");
      if (wave) {
        var rect = wave.getBoundingClientRect();
        var ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        freebiePlay(item, ratio);
      }
    };
    grid.onkeydown = function (e) {
      var wave = e.target.closest && e.target.closest("[data-freebie-wave]");
      if (!wave || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault();
      var row = wave.closest(".freebie-track"), item = freebieItemByKey(row.dataset.freebieKey);
      var audio = $("#pvAudioElement");
      var cur = audio && audio.getAttribute("src") === item.previewUrl && Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.currentTime / audio.duration : 0;
      freebiePlay(item, Math.max(0, Math.min(1, cur + (e.key === "ArrowRight" ? 0.08 : -0.08))));
    };
    if (!freebiesState.audioBound) {
      freebiesState.audioBound = true;
      var audio = $("#pvAudioElement");
      if (audio) ["play", "pause", "timeupdate", "loadedmetadata", "ended", "emptied"].forEach(function (ev) {
        audio.addEventListener(ev, function () {
          var pending = freebiesState.pendingSeek;
          if (pending && (ev === "loadedmetadata" || ev === "play") &&
              Number.isFinite(audio.duration) && audio.duration > 0) {
            var item = freebieItemByKey(pending.key);
            if (item && audio.getAttribute("src") === item.previewUrl) {
              audio.currentTime = audio.duration * pending.ratio;
              freebiesState.pendingSeek = null;
            }
          }
          freebieSyncRows();
        });
      });
    }
    freebieApplyFilter(freebiesState.filter, false);
    freebieSyncRows();
    freebieProbeDurations();
    var section = $("#freebies");
    if (section && !freebiesState.entered) {
      var enter = function () { freebiesState.entered = true; section.classList.add("freebies-in"); };
      if ("IntersectionObserver" in window && !freebiesReduced()) {
        new IntersectionObserver(function (ents, obs) {
          if (ents[0].isIntersecting) { enter(); obs.disconnect(); }
        }, { threshold: 0.05 }).observe(section);
      } else enter();
    } else if (section) section.classList.add("freebies-in");
  };

  /* ---------- studio links, TOS ----------
     (commission status mirrors removed 2026-12-14: status lives ONLY
     in the hero overlay panel, written by the shell) */
  function applyMirrors() {
    if (!settings) return;
    var links = settings.studio_links || {};
    var any = false;
    $$("[data-studio-link]").forEach(function (a) {
      var url = safeHttps(links[a.dataset.studioLink]);
      if (url) { a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.hidden = false; any = true; }
      else a.hidden = true;
    });
    var emptyNote = $("[data-studio-links-empty]");
    if (emptyNote) emptyNote.hidden = any;
  }
  function renderTos() {
    var box = $("#cmsTos"); if (!box || !cms) return;
    var now = Date.now();
    var versions = arr(cms.tos_versions).filter(function (row) {
      return row.status === "published" &&
        (!row.effective_at || (Number.isFinite(Date.parse(row.effective_at)) && Date.parse(row.effective_at) <= now));
    }).sort(function (a, b) { return Number(b.version_number || 0) - Number(a.version_number || 0); });
    var terms = versions.filter(function (r) { return r.service_id == null; })[0] || versions[0];
    if (!terms) { box.hidden = true; return; }
    var sections = arr(cms.tos_sections)
      .filter(function (row) { return row.tos_version_id === terms.tos_version_id; })
      .sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); });
    if (!sections.length) { box.hidden = true; return; }
    box.hidden = false;
    $("[data-tos-title]").textContent = clean(terms.title) || "Terms of Service";
    $("[data-tos-version]").textContent = "Version " + terms.version_number +
      (terms.effective_at ? " · Effective " + new Date(terms.effective_at).toLocaleDateString() : "");
    $("[data-tos-sections]").innerHTML = sections.map(function (s) {
      var body = clean(s.content_markdown).split(/\n{2,}/).map(function (para) {
        return "<p>" + esc(para).replace(/\n/g, "<br>") + "</p>";
      }).join("");
      return '<details class="tos-section"><summary>' + esc(clean(s.heading)) + "</summary>" + body + "</details>";
    }).join("");
  }

  /* ---------- calm services stack (owner 2026-12-14: reduce
     dizziness), scroll-linked settle: as the next card covers a
     sticky card, the covered card eases back (scale 1 -> .965,
     brightness 1 -> .92) in direct proportion to cover progress, so
     there is no abrupt cover and no jump; mapping is a pure function
     of scroll position. The wave only drifts on the card in focus
     (.wave-live); covered or off-centre cards hold still.
     Reduced-motion: no transform/filter, no wave-live. ---------- */
  var calmReduced = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var calmRaf = 0;
  function updateCalmStack() {
    calmRaf = 0;
    var cards = $$("[data-services-grid] .service-card:not([hidden])");
    var vh = window.innerHeight || 0;
    var focus = null, focusDist = Infinity;
    var state = cards.map(function (card, i) {
      var h = card.offsetHeight;
      if (!h) return null; /* view hidden: leave as-is, recomputed on return */
      var rect = card.getBoundingClientRect();
      var next = cards[i + 1];
      var cover = 0;
      if (next) {
        /* reference the sticky top, not the card's current top: at the
           page bottom the whole stack is pushed up together and a
           covered card must stay settled, not grow back */
        var stickyTop = parseFloat(getComputedStyle(card).top) || 0;
        var nextTop = next.getBoundingClientRect().top;
        cover = (stickyTop + h - nextTop) / h;
        cover = Math.max(0, Math.min(1, cover));
      }
      if (!calmReduced && cover < 0.55 && rect.bottom > 0 && rect.top < vh) {
        var dist = Math.abs((rect.top + rect.bottom) / 2 - vh / 2);
        if (dist < focusDist) { focusDist = dist; focus = card; }
      }
      return { card: card, cover: cover };
    });
    state.forEach(function (st) {
      if (!st) return;
      var card = st.card;
      if (calmReduced) {
        card.style.transform = "";
        card.style.filter = "";
        card.classList.remove("wave-live");
        return;
      }
      if (st.cover > 0.001) {
        card.style.transform = "scale(" + (1 - 0.035 * st.cover).toFixed(4) + ")";
        card.style.filter = "brightness(" + (1 - 0.08 * st.cover).toFixed(4) + ")";
      } else {
        card.style.transform = "";
        card.style.filter = "";
      }
      /* exactly one wave moves at a time: the card nearest centre */
      card.classList.toggle("wave-live", card === focus);
    });
  }
  function requestCalmStack() {
    if (!calmRaf) calmRaf = requestAnimationFrame(updateCalmStack);
  }
  addEventListener("scroll", requestCalmStack, { passive: true });
  addEventListener("resize", requestCalmStack);
  addEventListener("hashchange", requestCalmStack);

  /* ---------- FAQ Simple & Clear (owner-approved 2026-12-17) ----------
     Static markup in index.html; this only enhances: accordion,
     search, expand/collapse, topic jump + scrollspy, arrow-key travel.
     Jump controls are buttons (not hash links) so the tab router and
     #faq hash contract stay untouched. */
  (function initFaq() {
    var root = $("#faq");
    if (!root) return;
    var items = $$("[data-faq-item]", root);
    var reducedFaq = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.classList.add("faq-enhanced");
    function setOpen(item, open) {
      item.classList.toggle("open", open);
      $(".faq-q", item).setAttribute("aria-expanded", String(open));
    }
    items.forEach(function (item) {
      $(".faq-q", item).addEventListener("click", function () {
        setOpen(item, !item.classList.contains("open"));
      });
    });
    root.addEventListener("keydown", function (e) {
      if (["ArrowDown", "ArrowUp", "Home", "End"].indexOf(e.key) < 0) return;
      var btns = items.filter(function (i) { return !i.hidden; }).map(function (i) { return $(".faq-q", i); });
      var i = btns.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var next = e.key === "ArrowDown" ? btns[i + 1] : e.key === "ArrowUp" ? btns[i - 1]
        : e.key === "Home" ? btns[0] : btns[btns.length - 1];
      if (next) next.focus();
    });
    var expandBtn = $("#faqExpandAll", root), collapseBtn = $("#faqCollapseAll", root);
    if (expandBtn) expandBtn.addEventListener("click", function () {
      items.filter(function (i) { return !i.hidden; }).forEach(function (i) { setOpen(i, true); });
    });
    if (collapseBtn) collapseBtn.addEventListener("click", function () {
      items.forEach(function (i) { setOpen(i, false); });
    });
    var input = $("#faqSearch", root), clearBtn = $("#faqClearSearch", root),
        countEl = $("#faqCount", root), emptyEl = $("#faqEmpty", root);
    function applySearch() {
      var term = input.value.trim().toLowerCase();
      clearBtn.hidden = !term;
      var shown = 0;
      items.forEach(function (item) {
        var hit = !term || (item.getAttribute("data-text") || "").indexOf(term) >= 0;
        item.hidden = !hit;
        if (hit) shown++;
        var qt = $(".faq-qt", item), plain = qt.textContent;
        var at = term ? plain.toLowerCase().indexOf(term) : -1;
        if (at >= 0) {
          qt.innerHTML = esc(plain.slice(0, at)) + "<mark>" + esc(plain.slice(at, at + term.length)) + "</mark>" + esc(plain.slice(at + term.length));
        } else qt.textContent = plain;
      });
      $$(".faq-group", root).forEach(function (g) {
        g.hidden = !$$("[data-faq-item]", g).some(function (i) { return !i.hidden; });
      });
      emptyEl.hidden = shown > 0;
      countEl.textContent = term ? shown + " of " + items.length + " questions" : items.length + " questions";
    }
    if (input) {
      input.addEventListener("input", applySearch);
      clearBtn.addEventListener("click", function () { input.value = ""; applySearch(); input.focus(); });
      applySearch();
    }
    var jumps = $$("[data-faq-jump]", root);
    function markJump(id) {
      jumps.forEach(function (j) {
        if (j.getAttribute("data-faq-jump") === id) j.setAttribute("aria-current", "true");
        else j.removeAttribute("aria-current");
      });
    }
    jumps.forEach(function (j) {
      j.addEventListener("click", function () {
        var el = document.getElementById(j.getAttribute("data-faq-jump"));
        if (!el || el.hidden) return;
        markJump(el.id);
        var lenis = window.__perivelleLenis;
        if (lenis && !reducedFaq) lenis.scrollTo(el, { offset: -84, duration: 0.9 });
        else el.scrollIntoView({ behavior: reducedFaq ? "auto" : "smooth", block: "start" });
      });
    });
    if (jumps.length) markJump(jumps[0].getAttribute("data-faq-jump"));
    if ("IntersectionObserver" in window) {
      var spy = new IntersectionObserver(function (es) {
        es.forEach(function (en) { if (en.isIntersecting) markJump(en.target.id); });
      }, { rootMargin: "-15% 0px -55% 0px" });
      $$(".faq-group", root).forEach(function (g) { spy.observe(g); });
    }
  })();

  /* ---------- render orchestration ---------- */
  function renderAll() {
    var works = unifiedWorks();
    renderSelected(works);
    applyHashFilters();
    renderCatalog(works);
    decorateServices();
    requestCalmStack();
    renderServicesGlance();
    renderTeam();
    applyMirrors();
    renderTos();
    if (settings && arr(settings.freebies).length) window.perivelleRenderFreebies(settings.freebies);
  }
  document.addEventListener("perivelle-public-cms-ready", function (e) { cms = e.detail || cms; });
  document.addEventListener("perivelle:settings-ready", function (e) {
    settings = e.detail || settings;
    if (!cms && window.perivellePublicCmsData) cms = window.perivellePublicCmsData;
    renderAll();
  });
  /* static-first paint: avatar strip before CMS arrives */
  renderTeam();
  requestCalmStack();
  if (window.perivelleSiteSettings) {
    settings = window.perivelleSiteSettings;
    cms = window.perivellePublicCmsData || cms;
    renderAll();
  }
})();
