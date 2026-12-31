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
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return window.PVText("freebies_release_tba", "Release date to be announced");
    var d = new Date(value + "T00:00:00");
    return isNaN(d.getTime()) ? window.PVText("freebies_release_tba", "Release date to be announced")
      : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  var settings = null, cms = null, cmsLoaded = false;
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
            id: cr.producer_id, name: names[cr.producer_id] || "", role: clean(cr.credit_role) || window.PVText("works_producer_role_default", "Producer")
          });
        });
      return arr(cms.works).slice()
        .sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); })
        .map(function (w) {
          return {
            id: w.work_id, title: clean(w.title) || window.PVText("works_untitled", "Untitled work"), desc: clean(w.description),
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
      works.push({ id: w.id, title: clean(w.title) || window.PVText("works_untitled", "Untitled work"), desc: clean(w.description),
        catId: w.category || "", catName: clean(w.category) || "Works",
        audio: safeHttps(w.audio_url), video: safeHttps(w.video_url), cover: safeHttps(w.image),
        featured: true, duration: durationOf(w),
        credits: arr(w.credits).map(function (c) { return { id: c.producer_id, name: names[c.producer_id] || "", role: c.role || window.PVText("works_producer_role_default", "Producer") }; }) });
    });
    arr(settings && settings.portfolio_videos).forEach(function (cat) {
      arr(cat.video_works).forEach(function (w, i) {
        if (seen[w.work_id]) return; seen[w.work_id] = true;
        works.push({ id: w.work_id, title: clean(w.title) || window.PVText("works_untitled", "Untitled work"), desc: clean(w.description),
          catId: cat.id, catName: clean(cat.name), audio: "", video: safeHttps(arr(cat.videos)[i]),
          cover: "", featured: false, duration: durationOf(w),
          credits: arr(w.credits).map(function (c) { return { id: c.producer_id, name: names[c.producer_id] || "", role: c.role || window.PVText("works_producer_role_default", "Producer") }; }) });
      });
      arr(cat.audio_works).forEach(function (w) {
        if (seen[w.work_id]) return; seen[w.work_id] = true;
        works.push({ id: w.work_id, title: clean(w.title) || window.PVText("works_untitled", "Untitled work"), desc: clean(w.description),
          catId: cat.id, catName: clean(cat.name), audio: safeHttps(w.audio_url), video: "",
          cover: safeHttps(w.cover_image_url), featured: false, duration: durationOf(w),
          credits: arr(w.credits).map(function (c) { return { id: c.producer_id, name: names[c.producer_id] || "", role: c.role || window.PVText("works_producer_role_default", "Producer") }; }) });
      });
    });
    return works;
  }
  function categories() {
    if (cms && arr(cms.categories).length) {
      return arr(cms.categories).slice()
        .sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); })
        .map(function (c) { return { id: c.category_id, name: clean(c.name), description: clean(c.description) }; });
    }
    return arr(settings && settings.portfolio_categories).map(function (c) { return { id: c.id, name: clean(c.name), description: clean(c.description) }; });
  }
  function producers() {
    var list = arr(settings && settings.studio_producers).filter(function (p) { return p && p.active !== false; });
    if (list.length) return list;
    return arr(cms && cms.producers).map(function (p) {
      return { id: p.producer_id, name: clean(p.display_name), role: clean(p.role_title),
        bio: clean(p.biography), tags: arr(p.specializations).length ? p.specializations : arr(p.genres),
        photo: safeHttps(p.avatar_url), oc: p.appearance?.oc_gallery };
    });
  }

  /* ---------- play delegation: every play button drives the one player ---------- */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("[data-play-btn]");
    if (btn) {
      e.preventDefault(); e.stopPropagation();
      if (window.perivellePlayTrack) {
        window.perivellePlayTrack({ title: btn.dataset.title, artist: btn.dataset.artist || window.PVText("player_artist_default", "Perivelle Studio"), src: btn.dataset.src, cover: btn.dataset.cover || "", category: btn.dataset.category || "", stopOnEnded: /alert/i.test(btn.dataset.category || "") });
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
  /* play/pause are inline line SVG everywhere on the public site
     (owner 2026-12-22: no plain music/play glyphs in UI chrome) —
     same stroke language as the floating-player dock icons, which
     replaced text glyphs that rendered broken on the owner device.
     Static literals only; aria-labels on the buttons carry meaning. */
  var STAR_PATH = "M12 1.5 14.4 9.6 22.5 12 14.4 14.4 12 22.5 9.6 14.4 1.5 12 9.6 9.6Z";
  var starSvg = function (i) {
    var cls = "pv-star" + (i % 3 === 1 ? " pv-star--outline" : i % 3 === 2 ? " pv-star--accent" : "");
    return '<svg class="' + cls + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + STAR_PATH + '"/></svg>';
  };
  var PLAY_SVG = '<svg class="pv-play-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var PAUSE_SVG = '<svg class="pv-play-svg pv-pause-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5v14M15 5v14"/></svg>';
  function playBtn(work, cls) {
    if (!work.audio) return "";
    return '<button class="' + (cls || "pbtn") + '" type="button" data-play-btn data-src="' + esc(work.audio) +
      '" data-title="' + esc(work.title) + '" data-cover="' + esc(work.cover) +
      '" data-category="' + esc(work.catName || "") + '" data-artist="' + esc(producerNames(work) || window.PVText("player_artist_default", "Perivelle Studio")) +
      '" aria-label="' + esc(window.PVText("player_play_title_aria", "Play {title}", { title: work.title })) + '">' + PLAY_SVG + '</button>';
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
      var film = coverUsable(w)
        ? '<div class="film g' + (i % 3 + 1) + '"><img class="cover-img" src="' + esc(w.cover) +
          '" data-cover-src="' + esc(w.cover) + '" alt="" loading="lazy"><span>' + esc(w.title) + "</span></div>"
        : '<div class="film g' + (i % 3 + 1) + '"><span>' + esc(w.title) + "</span></div>";
      var action = w.audio ? playBtn(w)
        : (w.video ? '<a href="' + esc(w.video) + '" target="_blank" rel="noopener noreferrer">' + esc(window.PVText("home_watch_button", "Watch ↗")) + '</a>' : "");
      return '<article class="frame" data-featured="true">' + film + '<div class="fb">' +
        '<span class="cat">' + esc(w.catName.toUpperCase()) + (w.duration ? " · " + esc(w.duration) : "") +
        ' <span class="feat">' + esc(window.PVText("home_featured_badge", "★ FEATURED")) + '</span></span><b>' + esc(w.title) + "</b>" +
        (w.desc ? "<p>" + esc(w.desc) + "</p>" : "") +
        (creditLine(w) ? '<p class="credits-line">' + esc(creditLine(w)) + "</p>" : "") +
        '<div class="frow">' + action +
        '<a href="#commission-request" data-drawer-open>' + esc(window.PVText("home_commission_like_this", "Commission something like this")) + '</a></div></div></article>';
    }).join("");
    scanCoverImgs(board);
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

  /* ---------- Works library v4 (owner 2026-12-21) ----------
     Spotify-like category library, audio-only, no stage panel:
     left lists only categories that have published works (empty
     categories stay hidden and appear automatically when their
     first work is published; if the active category empties, fall
     back to All Works), right shows the category header (featured
     cover, title, count, play category) over that category's
     tracklist, with a flat per-category glow wash (not aurora)
     and a waveform per row. A work plays from its CMS audio_url —
     any HTTPS link (owner 2026-12-21: full Supabase — MP3 preview
     file in Supabase Storage via the existing admin upload, max
     15 MB, Supabase DB stores only the link, no DB migration, no
     Cloudflare R2). A published work without audio_url still
     shows, with a "No audio yet" chip and no active play control.
     Featured works sort first and carry a FEATURED badge. Owner
     2026-12-21 16:29 WIB: the Works now-playing player bar is
     gone (it stacked with the floating player); a work plays
     through the floating bottom player only (shell dock,
     perivellePlayTrack) — BGM works in place in the shuffled
     pool, other categories as ad-hoc tracks that never join the
     pool, next/prev/ended continuing into the BGM queue — except
     Sound Alerts (owner 2026-12-21 16:35 WIB): an alert takes over
     the floating player but stops on ended, replayable, never
     auto-shuffling into the pool. Exactly
     one audio element plays site-wide. The row follows the dock
     via its audio events (eq/pause glyph/waveform progress/error
     chip); switching category/producer re-renders only the list,
     so playback never resets. Stopping is pause on the row, the
     category head button, or the floating player (the old bar's
     Stop/Show-in-list went with the bar the owner removed).
     Waveform honesty: bars are a seeded motif (labelled as such
     in the tooltip) until real peaks are decoded from the audio
     itself. Peaks decode is deliberately bounded so it cannot
     burn Supabase egress for every row: it runs only for a work
     the visitor actually plays, one decode at a time, at most
     one probe per work+audio_url per session (failure/stall/CORS
     marks it tried, never retried on re-render), 10s abort
     timeout, files over the 15 MB preview cap are not decoded. */
  var lib = { works: [], cat: "", producer: "", openId: "", playing: false,
    error: false, ended: false, openSrc: "", pendingSeek: null,
    entered: false, bound: false, switchTimer: 0, headPlayState: "",
    durations: {}, probeFailed: {}, probeActive: false, brokenCovers: {},
    peaks: {}, peaksTried: {}, peaksActive: false, peaksPending: null, audioCtx: null };
  function reducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function stagger(i, step, cap) { return Math.min(i * step, cap) + "ms"; }
  function libAudio() { return $("#pvAudioElement"); } /* the one floating player */
  function workById(id) {
    return lib.works.filter(function (w) { return String(w.id) === String(id); })[0] || null;
  }
  function producerNames(work) {
    return work.credits.filter(function (c) { return c.name; })
      .map(function (c) { return c.name; }).join(", ");
  }
  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "—";
    var s = Math.floor(sec);
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }
  /* duration: CMS label when present, else probed/loaded metadata,
     else an honest em dash — never an invented number */
  function durationLabel(work) {
    if (work.duration) return work.duration;
    var d = lib.durations[String(work.id)];
    return Number.isFinite(d) && d > 0 ? fmtTime(d) : "—";
  }
  function hashStr(v) {
    var h = 0, s = String(v == null ? "" : v);
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }
  /* Category sidebar A2 compact (owner chose the compact sleeve
     prototype 2026-12-21): 56px category cards in a 256px sidebar,
     a 36px stacked-sleeve tile (two tilted back layers that fan
     open on hover/active, transform only) with a muted per-
     category accent spine, a line SVG icon (never a letter), the
     category name, a useful one-line descriptor, and a serif
     count. Icon, accent kind and descriptor are all picked from
     the NORMALIZED category name and every value below is a static
     literal — no CMS text is ever interpolated into the SVG, the
     data-cat-kind attribute or the descriptor, so escaping is
     unaffected. Unknown categories fall back to the generic
     sparkle, a calm plum accent and the "Custom audio"
     descriptor. The same line icon is reused in the category
     header (owner 2026-12-22: plain purple music note in the BGM
     header was ugly) as a small plum tile beside the kicker, so
     header and sidebar always agree and neither uses a glyph.
     Descriptors are English to match
     the site (the prototype mixed Indonesian/English). */
  var CAT_ICON_PATHS = {
    grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    waveform: '<path d="M4 10v4M8 7v10M12 5v14M16 8v8M20 10v4"/>',
    bell: '<path d="M12 4v1.6"/><path d="M7.5 16.5v-5a4.5 4.5 0 0 1 9 0v5"/><path d="M5.8 16.5h12.4"/><path d="M10.2 19.4a2 2 0 0 0 3.6 0"/>',
    bolt: '<path d="M13.2 2.8 5.6 13.2h5.2l-1 8 7.6-10.4h-5.2z"/>',
    disc: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="2.6"/><path d="M15.8 5.9a7.4 7.4 0 0 1 2.3 3.4"/>',
    moon: '<path d="M19.2 15.4A8.2 8.2 0 1 1 8.6 4.8a6.6 6.6 0 0 0 10.6 10.6z"/><path d="M18.6 3.8v2.6M17.3 5.1h2.6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.6 11a6.4 6.4 0 0 0 12.8 0"/><path d="M12 17.4V21M8.6 21h6.8"/>',
    sparkle: '<path d="M11 3.6 12.7 9 18 10.7 12.7 12.4 11 17.8 9.3 12.4 4 10.7 9.3 9z"/><path d="M18.4 15.6v3.2M16.8 17.2h3.2"/>',
    cover: '<circle cx="10" cy="14" r="6.5"/><circle cx="10" cy="14" r="1.8"/><path d="M15.2 3.6a9.4 9.4 0 0 1 5.3 5.2"/><path d="M20.8 5v3.8h-3.8"/>',
    layers: '<path d="M12 3.5 21 8l-9 4.5L3 8z"/><path d="M4.5 12.5 12 16l7.5-3.5"/><path d="M4.5 16.5 12 20l7.5-3.5"/>'
  };
  var CAT_META = {
    all: { icon: "grid", sub: "All studio works" },
    bgm: { icon: "waveform", sub: "Loops for streams" },
    alerts: { icon: "bell", sub: "Follow · sub · raid" },
    stinger: { icon: "bolt", sub: "Short transitions" },
    og: { icon: "disc", sub: "Original songs" },
    lore: { icon: "moon", sub: "Story music" },
    podcast: { icon: "mic", sub: "Intro & bed" },
    cover: { icon: "cover", sub: "Cover songs" },
    bundle: { icon: "layers", sub: "Bundled audio" },
    other: { icon: "sparkle", sub: "Custom audio" }
  };
  function catKind(name, isAll) {
    var n = clean(name).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (isAll || n === "all works" || n === "all") return "all";
    if (/alert/.test(n)) return "alerts";
    if (/stinger/.test(n)) return "stinger";
    if (/podcast/.test(n)) return "podcast";
    if (/lore/.test(n)) return "lore";
    if (/bundle/.test(n)) return "bundle";
    if (/cover/.test(n)) return "cover";
    if (/(^| )og( |$)|original|song/.test(n)) return "og";
    if (/(^| )bgm( |$)|background/.test(n)) return "bgm";
    return "other";
  }
  /* header category icon: same static line paths as the sidebar,
     rendered into #worksHeadIcon on every renderList so it follows
     the selected category; unknown kinds keep the sparkle fallback */
  function headIconHtml(kind) {
    var key = (CAT_META[kind] || CAT_META.other).icon;
    return '<svg class="wlib-head-icon-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false" ' +
      'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      CAT_ICON_PATHS[key] + "</svg>";
  }
  function catTileHtml(c) {
    var key = CAT_META[catKind(c.name, c.id === "")].icon;
    return '<span class="wlib-cat-tile" data-cat-icon="' + key + '" aria-hidden="true">' +
      '<span class="wlib-cat-face">' +
      '<svg class="wlib-cat-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" ' +
      'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      CAT_ICON_PATHS[key] + "</svg></span></span>";
  }
  /* cover placeholder direction C (owner 2026-12-21 14:38 WIB,
     prototype works-cover-placeholder-prototype-20261221): thin
     fox line SVG + soft stardust seeded per work on deep plum
     (light: pale lavender, mauve ink — CSS vars), replacing the
     bright pink-magenta gradient + big white note glyph the owner
     called ugly in the Works tab. The fox sits UNDER a real CMS
     cover image, so a real cover always wins unchanged and a
     broken cover image falls back to the fox, never a broken
     icon. Only seeded numbers are interpolated; no CMS text
     enters the SVG, so escaping is unaffected. No external
     asset, no aurora. */
  function foxPlaceholderSvg(seedKey) {
    var seed = (hashStr(seedKey) * 997 + 13) >>> 0;
    var rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    var stars = "";
    for (var i = 0; i < 7; i++) {
      stars += '<circle cx="' + (8 + rnd() * 84).toFixed(1) + '" cy="' + (8 + rnd() * 40).toFixed(1) +
        '" r="' + (0.9 + rnd() * 1.3).toFixed(1) + '" fill="currentColor" opacity="' +
        (0.35 + rnd() * 0.5).toFixed(2) + '"/>';
    }
    return '<svg class="wlib-fox" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + stars +
      '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">' +
      '<path d="M26 30 L34 58 L50 76 L66 58 L74 30 L58 42 L42 42 Z"/>' +
      '<path d="M34 58 L50 66 L66 58" opacity=".55"/></g>' +
      '<circle cx="41" cy="54" r="2.4" fill="currentColor"/>' +
      '<circle cx="59" cy="54" r="2.4" fill="currentColor"/>' +
      '<circle cx="50" cy="70" r="2" fill="currentColor" opacity=".8"/></svg>';
  }
  function coverUsable(work) {
    return !!(work && work.cover && !lib.brokenCovers[work.cover]);
  }
  /* fox placeholder + (real cover image on top when usable).
     Owner 2026-12-21 15:03 WIB: broken cover URL still painted
     the browser broken-image icon over the fox. A visible <img>
     paints that icon while its load is pending/failing, before
     any error handler can remove it, so every cover img now
     starts invisible (.cover-img opacity 0 in CSS) and is only
     revealed by coverLoaded() after a successful load. Pending,
     404, CORS-blocked and expired-CDN covers therefore show the
     clean placeholder only, never the broken icon. */
  function coverArtHtml(work, lazy) {
    return foxPlaceholderSvg(String(work.id) + "|" + work.title) +
      (coverUsable(work)
        ? '<img class="cover-img" src="' + esc(work.cover) + '" data-cover-src="' + esc(work.cover) +
          '" alt=""' + (lazy ? ' loading="lazy"' : "") + ">"
        : "");
  }
  function coverArtOf(img) {
    return img.closest ? img.closest(".wlib-head-art,.wlib-cover-art") : null;
  }
  function coverLoaded(img) {
    img.classList.add("is-loaded");
    var art = coverArtOf(img);
    if (art) art.classList.remove("is-placeholder"); /* real cover: white blobs return, as before */
  }
  function coverBroken(img) {
    var src = img.getAttribute("data-cover-src");
    if (src) lib.brokenCovers[src] = true; /* session memory: re-renders never retry it */
    var art = coverArtOf(img);
    if (art) art.classList.add("is-placeholder");
    var collage = img.closest ? img.closest("#freebiesCollage") : null;
    img.remove(); /* placeholder underneath (fox / gradient / initial) stays clean */
    if (collage && src) syncCollage(collage);
  }
  /* collage after a broken cover drops out: recount the grid, and
     when no usable cover remains restore the brand image captured
     before the first collage render (gradient stays if that too
     fails; the brand img carries no data-cover-src, so it is
     never restored twice / retried) */
  function syncCollage(collage) {
    var covers = collage.querySelectorAll("img[data-cover-src]");
    collage.classList.toggle("is-collage", covers.length > 1);
    if (!covers.length && !collage.querySelector("img")) {
      var brand = collage.getAttribute("data-brand-src");
      if (brand) {
        collage.innerHTML = '<img class="cover-img" src="' + esc(brand) +
          '" alt="" width="168" height="168">';
        scanCoverImgs(collage);
      }
    }
  }
  /* cached images may finish before/without a load event reaching
     the delegated listener (or error while the tab was hidden):
     after every render, settle already-complete cover imgs from
     complete+naturalWidth. Still-pending (incl. lazy, not yet
     started) imgs stay invisible until load/error decides. */
  function scanCoverImgs(root) {
    if (!root || !root.querySelectorAll) return;
    $$("img.cover-img", root).forEach(function (img) {
      if (!img.getAttribute("src") || !img.complete) return;
      if (img.naturalWidth > 0) coverLoaded(img); else coverBroken(img);
    });
  }
  /* one delegated pair for every cover surface in this file
     (Works rows/header, Selected Works film, Freebies row +
     collage); registered before first render, capture phase
     because load/error do not bubble */
  document.addEventListener("load", function (e) {
    var t = e.target;
    if (t && t.tagName === "IMG" && t.classList.contains("cover-img")) {
      if (t.naturalWidth > 0) coverLoaded(t); else coverBroken(t);
    }
  }, true);
  document.addEventListener("error", function (e) {
    var t = e.target;
    if (t && t.tagName === "IMG" && t.classList.contains("cover-img")) coverBroken(t);
  }, true);
  /* v4 glow wash colour per category (prototype v4 palette, mapped
     from the CMS category name; unknown categories fall to plum) */
  function glowFor(name, isAll) {
    if (isAll) return "#86198f";
    var n = clean(name).toLowerCase();
    if (/bundle/.test(n)) return "#9333ea";
    if (/alert/.test(n)) return "#ec4899";
    if (/stinger/.test(n)) return "#d97706";
    if (/cover/.test(n)) return "#db2777";
    if (/lore/.test(n)) return "#a78bfa";
    if (/podcast/.test(n)) return "#2fbf8f";
    if (/og|original|song/.test(n)) return "#6366f1";
    if (/bgm|background/.test(n)) return "#7c3aed";
    return "#86198f";
  }
  function firstProducerName(work) {
    var c = work.credits.filter(function (x) { return clean(x.name); })[0];
    return c ? clean(c.name) : "";
  }
  /* Works row chip (owner 2026-12-22 10:53 WIB: the small pink/
     purple circle with a white music note beside "BGM"/"Sound
     Alerts" was ugly; 10:54 "coba ganti yang keren"): that circle
     was the empty-producer avatar fallback, read as a category
     chip. It is now a mini stacked sleeve in the sidebar/header
     language — two tilted back layers, plum face with stardust
     dots, the category line icon (waveform BGM, bell alerts, ...)
     so sidebar, header and row always agree, producer or not.
     A credited producer keeps a tiny initial disc fused to the
     sleeve corner; no producer = no disc, never an invented
     credit. Category/producer text stays in the sub line, so the
     chip is aria-hidden decoration. Only the static icon key and
     the escaped initial are interpolated. */
  function rowChipHtml(work) {
    var kind = catKind(work.catName, false);
    var key = (CAT_META[kind] || CAT_META.other).icon;
    var name = clean(firstProducerName(work)).replace(/\s*\([^)]*\)\s*$/, "");
    var initial = name ? (name.split(/\s+/).pop() || "")[0].toUpperCase() : "";
    return '<span class="wlib-row-chip" data-cat-kind="' + kind + '" data-cat-icon="' + key +
      '" aria-hidden="true"><span class="wlib-row-chip-face">' +
      '<svg class="wlib-row-chip-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" ' +
      'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      CAT_ICON_PATHS[key] + "</svg>" +
      (initial ? '<span class="wlib-row-chip-initial">' + esc(initial) + "</span>" : "") +
      "</span></span>";
  }
  /* waveform bars: real decoded peaks when this session has them
     for this exact audio_url, otherwise a deterministic seeded
     motif. The tooltip + data-wave-src say which; motif bars are
     never presented as real peaks. */
  var WAVE_BARS = 30;
  function motifHeights(id) {
    var seed = (hashStr(id) * 997 + 13) >>> 0;
    var rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    var out = [];
    for (var i = 0; i < WAVE_BARS; i++) {
      var env = 0.45 + 0.55 * Math.sin(Math.PI * (i + 1) / (WAVE_BARS + 1));
      out.push(Math.round(22 + 78 * env * (0.35 + 0.65 * rnd())));
    }
    return out;
  }
  function waveHtml(work, open, ratio) {
    var real = lib.peaks[String(work.id)];
    var hasPeaks = !!(real && real.src === work.audio && work.audio);
    var heights = hasPeaks ? real.heights : motifHeights(work.id);
    var title = !work.audio ? window.PVText("works_waveform_motif", "Waveform motif")
      : hasPeaks ? window.PVText("works_waveform_seek", "Waveform — click to seek") : window.PVText("works_waveform_motif_seek", "Waveform motif — click to seek");
    return '<span class="wlib-wave" data-wave-id="' + esc(work.id) + '" data-wave-src="' +
      (hasPeaks ? "peaks" : "motif") + '" aria-hidden="true" title="' + esc(title) + '">' +
      heights.map(function (h, bi) {
        return '<i style="height:' + h + '%"' +
          (open && bi < ratio * WAVE_BARS ? ' class="played"' : "") + "></i>";
      }).join("") + "</span>";
  }
  /* Re-rendering via innerHTML destroys the focused element; capture
     its key first and refocus the equivalent after. No-op when focus
     is outside the container, so renders never steal focus. */
  function captureFocus(container, attr, fallbackSel) {
    var ae = document.activeElement;
    if (!container || !ae || !container.contains(ae) || !ae.getAttribute("data-" + attr)) return function () {};
    var val = ae.getAttribute("data-" + attr);
    return function () {
      var el = null;
      $$("[data-" + attr + "]", container).forEach(function (n) {
        if (n.getAttribute("data-" + attr) === val) el = n;
      });
      if (!el && fallbackSel) el = $(fallbackSel);
      if (el) el.focus({ preventScroll: true });
    };
  }
  /* categories derived from the works themselves, in CMS category
     order; a work whose category row is missing still gets its
     category listed under its own name instead of vanishing */
  function libCategories() {
    var out = [{ id: "", name: window.PVText("works_all_works", "All Works") }], seen = { "": true };
    categories().forEach(function (c) {
      var id = String(c.id);
      if (!seen[id] && lib.works.some(function (w) { return String(w.catId) === id; })) {
        seen[id] = true; out.push({ id: id, name: c.name || "Works", description: clean(c.description) });
      }
    });
    lib.works.forEach(function (w) {
      var id = String(w.catId || "");
      if (id && !seen[id]) { seen[id] = true; out.push({ id: id, name: w.catName || "Works" }); }
    });
    return out;
  }
  function libProducers() {
    return producers().filter(function (p) {
      return lib.works.some(function (w) {
        return w.credits.some(function (c) { return String(c.id) === String(p.id); });
      });
    });
  }
  function normalizeLib() {
    if (lib.cat && !lib.works.some(function (w) { return String(w.catId) === lib.cat; })) lib.cat = "";
    if (lib.producer && !libProducers().some(function (p) { return String(p.id) === lib.producer; })) lib.producer = "";
    if (lib.openId && !workById(lib.openId)) clearOpenWork(true, false);
  }
  function visibleWorks() {
    return lib.works.filter(function (w) {
      if (lib.cat && String(w.catId) !== lib.cat) return false;
      if (lib.producer && !w.credits.some(function (c) { return String(c.id) === lib.producer; })) return false;
      return true;
    }).slice().sort(function (a, b) {
      return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); /* featured first, stable otherwise */
    });
  }
  /* mobile chip strip: scroll only the strip (never the page) so a
     far active chip is visible; instant on first render/reduced */
  function scrollActiveChipIntoStrip(instant) {
    var strip = $("#worksCats"), active = $('.wlib-cat[aria-pressed="true"]');
    if (!strip || !active || strip.scrollWidth <= strip.clientWidth) return;
    var left = active.offsetLeft, right = left + active.offsetWidth;
    if (left >= strip.scrollLeft && right <= strip.scrollLeft + strip.clientWidth) return;
    var max = strip.scrollWidth - strip.clientWidth;
    var target = Math.max(0, Math.min(max, left - (strip.clientWidth - active.offsetWidth) / 2));
    strip.scrollTo({ left: target, behavior: (instant || reducedMotion()) ? "auto" : "smooth" });
  }
  function renderCats(first) {
    var box = $("#worksCats"); if (!box) return;
    normalizeLib();
    var restore = captureFocus(box, "cat", '.wlib-cat[data-cat=""]');
    var enter = first && !reducedMotion();
    var prevScroll = box.scrollLeft;
    box.innerHTML = libCategories().map(function (c, i) {
      var n = c.id === "" ? lib.works.length
        : lib.works.filter(function (w) { return String(w.catId) === c.id; }).length;
      var kind = catKind(c.name, c.id === "");
      return '<button class="wlib-cat' + (enter ? " wlib-cat-enter" : "") + '" type="button" data-cat="' + esc(c.id) +
        '" data-cat-kind="' + kind + '" aria-pressed="' + String(lib.cat === c.id) + '" aria-label="' +
        esc(window.PVText("works_category_aria_template", "{category}, {count} {unit}", { category: c.name, count: n, unit: window.PVText(n === 1 ? "works_count_unit_one" : "works_count_unit_many", n === 1 ? "work" : "works") })) + '"' +
        (enter ? ' style="--d:' + stagger(i, 45, 270) + '"' : "") + ">" +
        catTileHtml(c) +
        '<span class="wlib-cat-meta"><span class="wlib-cat-name">' + esc(c.name) + "</span>" +
        '<span class="wlib-cat-sub">' + esc(clean(c.description) || window.PVText("works_category_sub_" + kind, CAT_META[kind].sub)) + "</span></span>" +
        '<span class="wlib-cat-count">' + n + "</span></button>";
    }).join("");
    box.scrollLeft = prevScroll;
    scrollActiveChipIntoStrip(first);
    restore();
  }
  function renderProducers(first) {
    var row = $("#worksProducerRow"), box = $("#worksProducers");
    if (!row || !box) return;
    var prods = libProducers();
    row.hidden = !prods.length;
    if (!prods.length) { box.innerHTML = ""; return; }
    var restore = captureFocus(box, "producer");
    var enter = first && !reducedMotion();
    var chip = function (id, name, i) {
      return '<button class="wlib-pchip' + (enter ? " wlib-chip-enter" : "") + '" type="button" data-producer="' + esc(id) +
        '" aria-pressed="' + String(lib.producer === id) + '"' +
        (enter ? ' style="--d:' + stagger(i, 40, 160) + '"' : "") + ">" + esc(name) + "</button>";
    };
    box.innerHTML = chip("", window.PVText("studio_all_producers", "All producers"), 0) + " " + prods.map(function (p, i) {
      return chip(String(p.id), clean(p.name) || window.PVText("studio_unnamed_producer", "Unnamed producer"), i + 1);
    }).join(" ");
    restore();
  }
  /* category/producer switch: rows fade-slide out (115ms), new rows
     + header in staggered; clicks never locked, last choice wins;
     reduced-motion renders immediately. Playback is untouched:
     the floating player lives outside the list. */
  function switchList() {
    if (reducedMotion()) { renderList("none"); return; }
    var rows = $("#worksRows");
    if (rows) rows.classList.add("rows-leaving");
    clearTimeout(lib.switchTimer);
    lib.switchTimer = setTimeout(function () {
      if (rows) rows.classList.remove("rows-leaving");
      renderList("switch");
    }, 115);
  }
  function renderList(mode) {
    var rowsBox = $("#worksRows"); if (!rowsBox) return;
    normalizeLib();
    var animate = mode !== "none" && !reducedMotion();
    if (animate && mode === "switch") {
      var head = $(".wlib-head");
      if (head) { head.classList.remove("head-in"); void head.offsetWidth; head.classList.add("head-in"); }
    }
    var restore = captureFocus(rowsBox, "work-id", '.wlib-pchip[aria-pressed="true"]');
    var cats = libCategories();
    var activeCat = cats.filter(function (c) { return c.id === lib.cat; })[0] || cats[0];
    var list = visibleWorks();
    /* v4 header + glow follow the selected category; the header
       cover is the category's featured work (else its first work),
       ignoring the producer filter, like the prototype */
    var main = $("#worksMain");
    if (main) main.style.setProperty("--wlib-glow", glowFor(activeCat.name, !lib.cat));
    var inCat = lib.works.filter(function (w) { return !lib.cat || String(w.catId) === lib.cat; })
      .slice().sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); });
    var feat = inCat[0] || null;
    var title = $("#worksListTitle"), tile = $("#worksHeadTile"), count = $("#worksListCount");
    if (title) title.textContent = activeCat.name || "Works";
    var headIcon = $("#worksHeadIcon");
    if (headIcon) {
      var headKind = catKind(activeCat.name, !lib.cat);
      headIcon.dataset.catKind = headKind;
      headIcon.dataset.catIcon = (CAT_META[headKind] || CAT_META.other).icon;
      headIcon.innerHTML = headIconHtml(headKind);
    }
    if (tile) {
      tile.style.background = "";
      var art = $("#worksHeadArt");
      if (art) {
        art.classList.add("is-placeholder"); /* until cover img loads (coverLoaded) */
        art.innerHTML = feat ? coverArtHtml(feat, false)
          : foxPlaceholderSvg("category|" + activeCat.name);
      }
    }
    var featEl = $("#worksHeadFeat");
    if (featEl) {
      featEl.innerHTML = feat
        ? esc(feat.featured ? window.PVText("works_featured_prefix", "Featured:") + " " : window.PVText("works_cover_prefix", "Cover:") + " ") + "<strong>" + esc(feat.title) + "</strong>" +
          (producerNames(feat) ? " · " + esc(producerNames(feat)) : "")
        : esc(window.PVText("works_empty_title", "No works yet"));
    }
    if (count) {
      var prod = libProducers().filter(function (p) { return String(p.id) === lib.producer; })[0];
      count.textContent = !cmsLoaded ? "Loading the catalogue…" : window.PVText("works_count_template", "{shown} of {total} {unit}", { shown: list.length, total: lib.works.length, unit: window.PVText(lib.works.length === 1 ? "works_count_unit_one" : "works_count_unit_many", lib.works.length === 1 ? "work" : "works") }) + (prod ? " · " + prod.name : "");
    }
    var audioEl = libAudio();
    var dockOnOpen = !!(audioEl && lib.openSrc && audioEl.getAttribute("src") === lib.openSrc);
    var openRatio = lib.error ? 0 : (lib.ended ? 1
      : (dockOnOpen && Number.isFinite(audioEl.duration) && audioEl.duration > 0
        ? Math.min(1, (audioEl.currentTime || 0) / audioEl.duration) : 0));
    rowsBox.innerHTML = list.map(function (w, i) {
      var open = String(w.id) === lib.openId;
      var playable = !!w.audio;
      var names = producerNames(w);
      var sub = [w.catName, names].filter(Boolean).join(" · ");
      /* open row icon = what a click does: eq while playing, play
         SVG to resume/retry while paused or in error (not pause,
         which read as already-paused state); ended returns to index */
      var base = open && !lib.ended ? (lib.playing
        ? '<span class="wlib-row-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : PLAY_SVG) : starSvg(i);
      return '<tr data-work-id="' + esc(w.id) + '" data-playable="' + String(playable) + '"' +
        (playable ? ' tabindex="0" role="button" aria-label="' +
          esc(window.PVText(open && lib.error ? "player_retry_title_aria" : (open && lib.playing && !lib.ended ? "player_pause_title_aria" : "player_play_title_aria"), (open && lib.error ? "Retry play {title}" : (open && lib.playing && !lib.ended ? "Pause {title}" : "Play {title}")), { title: w.title }) + ", " + w.catName + (open && lib.error ? ", " + window.PVText("player_audio_load_error", "Audio could not be loaded").toLowerCase() : "")) + '"' : "") +
        (open ? ' aria-current="true"' : "") +
        ' class="' + (open ? "active" : "") + (animate ? (mode === "enter" ? " row-enter" : " row-switch") : "") + '"' +
        (animate ? ' style="--d:' + stagger(i, mode === "enter" ? 42 : 30, mode === "enter" ? 336 : 150) + '"' : "") + ">" +
        '<td class="wlib-num"><span class="wlib-num-inner"><span class="wlib-num-base">' + base + "</span>" +
        (playable ? '<span class="wlib-num-hover" aria-hidden="true">' + (open && lib.playing && !lib.ended ? PAUSE_SVG : PLAY_SVG) + "</span>" : "") +
        "</span></td>" +
        '<td><div class="wlib-title-cell">' +
        '<span class="wlib-cover" aria-hidden="true">' +
        '<span class="wlib-cover-art is-placeholder">' +
        coverArtHtml(w, true) + "</span></span>" +
        '<span class="wlib-t-text"><span class="wlib-t-main">' + esc(w.title) + "</span>" +
        (w.featured ? ' <span class="wlib-feat">' + esc(window.PVText("works_featured_badge", "FEATURED")) + '</span>' : "") +
        '<span class="wlib-t-sub">' + rowChipHtml(w) + "<span>" + esc(sub) + "</span>" +
        (playable ? (open && lib.error
          ? ' <span class="wlib-noaudio-chip wlib-error-chip">' + esc(window.PVText("player_audio_load_error", "Audio could not be loaded")) + '</span>' : "")
          : ' <span class="wlib-noaudio-chip">' + esc(window.PVText("works_no_audio_yet", "No audio yet")) + '</span>') + "</span>" +
        (w.desc ? '<span class="wlib-t-sub"><span>' + esc(w.desc) + "</span></span>" : "") +
        "</span>" + waveHtml(w, open, openRatio) + "</div></td>" +
        '<td class="wlib-cat-col">' + esc(w.catName || "Works") + "</td>" +
        '<td class="wlib-prod-col">' + esc(names || "—") + "</td>" +
        '<td class="wlib-dur" data-dur-for="' + esc(w.id) + '">' + esc(durationLabel(w)) + "</td></tr>";
    }).join("");
    var empty = $("#worksEmpty");
    if (empty) {
      empty.hidden = list.length > 0;
      if (!list.length) {
        var inCat = lib.works.filter(function (w) { return !lib.cat || String(w.catId) === lib.cat; }).length;
        var prodName = (libProducers().filter(function (p) { return String(p.id) === lib.producer; })[0] || {}).name || "";
        if (!lib.works.length) {
          $("#worksEmptyTitle").textContent = window.PVText("works_empty_title", "No works yet");
          $("#worksEmptySub").textContent = window.PVText("works_empty_text", "No published works yet. Categories appear here once they have works.");
        } else if (!inCat) {
          $("#worksEmptyTitle").textContent = window.PVText("works_empty_title", "No works yet");
          $("#worksEmptySub").textContent = window.PVText("works_empty_text", "No published works yet. Categories appear here once they have works.");
        } else {
          $("#worksEmptyTitle").textContent = window.PVText("works_empty_producer_category", "No works by {producer} in {category}", { producer: prodName, category: activeCat.name });
          $("#worksEmptySub").textContent = window.PVText("works_empty_filter_text", "Nothing matches this category + producer filter. Try All producers or another category.");
        }
      }
    }
    scanCoverImgs($("#worksLibrary"));
    syncHeadPlay(list);
    restore();
    probeDurations(list);
  }
  /* metadata durations, probed strictly one at a time
     (preload=metadata only) and written into the row cell in
     place — no re-render, so focus/playback are never disturbed.
     A work that fails (404/network error/invalid duration) or
     stalls past the timeout is marked failed for the rest of the
     session and never probed again, however often the list
     re-renders: one dead audio_url must not retry-loop against
     Supabase Storage or starve the valid works behind it.
     Failures stay "—" (playing the work still fills it in). */
  function probeDurations(list) {
    if (lib.probeActive) return; /* one active probe, ever */
    var queue = list.filter(function (w) {
      return w.audio && !w.duration && !Number.isFinite(lib.durations[String(w.id)]) &&
        !lib.probeFailed[String(w.id)];
    });
    if (!queue.length) return;
    var w = queue[0], id = String(w.id);
    lib.probeActive = true;
    var probe = document.createElement("audio");
    probe.preload = "metadata";
    var settled = false;
    var timer = setTimeout(function () { finish(false); }, 5000);
    var finish = function (ok) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      lib.probeActive = false;
      if (!ok) lib.probeFailed[id] = true;
      probe.removeAttribute("src");
      try { probe.load(); } catch (e) { /* abort a stalled fetch */ }
      probeDurations(visibleWorks());
    };
    probe.addEventListener("loadedmetadata", function () {
      var ok = Number.isFinite(probe.duration) && probe.duration > 0;
      if (ok) {
        lib.durations[id] = probe.duration;
        $$("[data-dur-for]").forEach(function (cell) {
          if (cell.getAttribute("data-dur-for") === id) cell.textContent = fmtTime(probe.duration);
        });
        if (lib.openId === id) syncPlayUI();
      }
      finish(ok);
    });
    probe.addEventListener("error", function () { finish(false); });
    probe.src = w.audio;
  }
  /* play-category button: first playable work in the visible list;
     pause/resume when that work is the open one, aria-disabled
     (click is a no-op) when the view has no audio work at all */
  function syncHeadPlay(list) {
    var btn = $("#worksHeadPlay"); if (!btn) return;
    var first = (list || visibleWorks()).filter(function (w) { return w.audio; })[0] || null;
    var playingFirst = !!(first && String(first.id) === lib.openId && lib.playing && !lib.ended);
    var errorFirst = !!(first && String(first.id) === lib.openId && lib.error);
    var cats = libCategories();
    var activeCat = cats.filter(function (c) { return c.id === lib.cat; })[0] || cats[0];
    /* state key carries the first work's title + error flag too, so
       a CMS rename or a broken first file relabels the button
       instead of leaving a stale aria-label */
    var state = (first ? String(first.id) + "~" + first.title : "-") + "|" +
      playingFirst + "|" + errorFirst + "|" + activeCat.name;
    if (state === lib.headPlayState) return;
    lib.headPlayState = state;
    btn.innerHTML = playingFirst ? PAUSE_SVG : PLAY_SVG;
    btn.setAttribute("aria-disabled", String(!first));
    btn.setAttribute("aria-label", first
      ? window.PVText(errorFirst ? "player_retry_title_aria" : (playingFirst ? "player_pause_title_aria" : "player_play_title_aria"),
          errorFirst ? "Retry play {title}" : (playingFirst ? "Pause {title}" : "Play {title}"),
          { title: activeCat.name + " — " + first.title }) +
        (errorFirst ? ", " + window.PVText("player_audio_load_error", "Audio could not be loaded").toLowerCase() : "")
      : window.PVText("works_no_audio_preview_category", "No audio preview in {category} yet", { category: activeCat.name }));
    btn.title = first
      ? window.PVText(errorFirst ? "works_retry_first_aria" : (playingFirst ? "works_pause_first_aria" : "works_play_first_aria"),
          errorFirst ? "Retry play first audio work: {title}" : (playingFirst ? "Pause first audio work: {title}" : "Play first audio work: {title}"),
          { title: first.title })
      : window.PVText("works_no_audio_view", "No work with audio in this view yet");
  }
  /* no Works player bar (owner 2026-12-21 16:29 WIB): the floating
     player shows title/producer/category/cover and owns
     play/pause/next/prev/seek/volume; here only the active row's
     waveform progress is painted in place (no re-render, so
     hover/focus never churn while playing) and the category head
     button follows. Row eq/glyph/error chip render in renderList. */
  function syncPlayUI() {
    var audio = libAudio();
    var ratio = 0;
    if (lib.openId && !lib.error && audio && audio.getAttribute("src") === lib.openSrc &&
        Number.isFinite(audio.duration) && audio.duration > 0) {
      ratio = lib.ended ? 1 : Math.min(1, (audio.currentTime || 0) / audio.duration);
    }
    $$("#worksRows tr.active .wlib-wave i").forEach(function (bar, bi) {
      bar.classList.toggle("played", bi < ratio * WAVE_BARS);
    });
    syncHeadPlay(visibleWorks());
  }
  function seekToRatio(ratio) {
    var audio = libAudio(); if (!audio || !lib.openId) return;
    if (audio.getAttribute("src") !== lib.openSrc) return;
    var r = Math.max(0, Math.min(1, ratio));
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      var wasEnded = lib.ended;
      lib.ended = false;
      try { audio.currentTime = r * audio.duration; } catch (e) { /* metadata race */ }
      syncPlayUI();
      if (wasEnded) renderList("none"); /* row glyph back to paused state */
    } else {
      lib.pendingSeek = r; /* applied on loadedmetadata */
    }
  }
  /* bounded real-peaks decode (see the v4 header comment): only a
     played work, one at a time, one probe per work+url per session
     whatever happens, 10s abort, >15 MB never decoded. Any failure
     (404, CORS, stall, decode error) leaves the labelled motif. */
  function maybeDecodePeaks(work) {
    if (!work || !work.audio || typeof fetch !== "function") return;
    var id = String(work.id), src = work.audio;
    if (lib.peaks[id] && lib.peaks[id].src === src) return;
    if (lib.peaksTried[id] === src) return;
    if (lib.peaksActive) { lib.peaksPending = work; return; }
    lib.peaksTried[id] = src; /* marked before the probe: no retry loop */
    lib.peaksActive = true;
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 10000);
    var done = function () {
      clearTimeout(timer);
      lib.peaksActive = false;
      var next = lib.peaksPending; lib.peaksPending = null;
      if (next && String(next.id) !== id) maybeDecodePeaks(next);
    };
    fetch(src, ctrl ? { signal: ctrl.signal, cache: "force-cache" } : { cache: "force-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("peaks http " + res.status);
        var len = Number(res.headers.get("content-length") || 0);
        if (len > 15 * 1024 * 1024) { if (ctrl) ctrl.abort(); throw new Error("peaks too large"); }
        return res.arrayBuffer();
      })
      .then(function (buf) {
        if (buf.byteLength > 15 * 1024 * 1024) throw new Error("peaks too large");
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) throw new Error("no webaudio");
        if (!lib.audioCtx) lib.audioCtx = new AC();
        if (lib.audioCtx.state === "suspended") lib.audioCtx.resume().catch(function () {});
        return lib.audioCtx.decodeAudioData(buf);
      })
      .then(function (decoded) {
        if (!decoded || !(decoded.duration > 0) || decoded.duration > 900) return;
        var ch0 = decoded.getChannelData(0);
        var ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;
        var per = Math.floor(ch0.length / WAVE_BARS) || 1;
        var heights = [], max = 0;
        for (var b = 0; b < WAVE_BARS; b++) {
          var peak = 0, start = b * per;
          for (var i = start; i < Math.min(start + per, ch0.length); i += 16) {
            var v = Math.abs(ch0[i]) + (ch1 ? Math.abs(ch1[i]) : 0);
            if (v > peak) peak = v;
          }
          heights.push(peak); if (peak > max) max = peak;
        }
        heights = heights.map(function (v) {
          return max > 0 ? Math.round(14 + 86 * (v / max)) : 14;
        });
        /* the work may have been deleted or its audio_url changed
           while decoding: only keep/paint peaks that still match */
        var current = workById(id);
        if (!current || current.audio !== src) return;
        lib.peaks[id] = { src: src, heights: heights };
        $$("#worksRows tr[data-work-id]").forEach(function (tr) {
          if (tr.getAttribute("data-work-id") !== id) return;
          var wave = tr.querySelector(".wlib-wave"); if (!wave) return;
          var audio = libAudio();
          var ratio = String(id) === lib.openId && audio && audio.getAttribute("src") === src &&
            Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.min(1, (audio.currentTime || 0) / audio.duration) : 0;
          wave.setAttribute("data-wave-src", "peaks");
          wave.setAttribute("title", "Waveform — click to seek");
          wave.innerHTML = heights.map(function (h, bi) {
            return '<i style="height:' + h + '%"' +
              (String(id) === lib.openId && bi < ratio * WAVE_BARS ? ' class="played"' : "") + "></i>";
          }).join("");
        });
      })
      .catch(function () { /* motif stays, tried marker prevents retries */ })
      .then(done, done);
  }
  function setPlaying(on) {
    lib.playing = on;
    if (on) { lib.ended = false; lib.error = false; }
    syncPlayUI();
    renderList("none"); /* row eq/glyph/aria follow the floating player */
  }
  function isSoundAlertWork(w) {
    return /alert/i.test(w.catName || "") || /alert/i.test(String(w.catId || ""));
  }
  function dockTrackFor(w) {
    return { title: w.title, artist: producerNames(w) || window.PVText("player_artist_default", "Perivelle Studio"),
      src: w.audio, cover: w.cover, category: w.catName || "Works",
      stopOnEnded: isSoundAlertWork(w) };
  }
  /* Works plays through the floating player only (owner 2026-12-21
     16:29 WIB). BGM works play in place in the shuffled pool;
     other categories are ad-hoc tracks that never join the pool,
     with next/prev/ended continuing into the BGM queue (shell).
     Row click toggles play/pause — that pause, the category head
     button, and the floating pause are the clear stop controls
     replacing the removed bar's Stop. */
  function toggleWork(id, seekRatio) {
    var w = workById(id);
    if (!w || !w.audio) return; /* no audio_url: honest no-op, no dead control */
    var audio = libAudio();
    if (!audio || !window.perivellePlayTrack) return;
    if (window.perivelleOpenAudioPlayer) window.perivelleOpenAudioPlayer();
    var sameOpen = lib.openId === String(id) && lib.openSrc === w.audio &&
      audio.getAttribute("src") === w.audio;
    if (sameOpen && seekRatio == null && lib.playing && !lib.ended && !lib.error) {
      audio.pause(); /* pause event syncs the row */
      return;
    }
    if (sameOpen && seekRatio != null && !lib.error) {
      var wasEnded = lib.ended;
      seekToRatio(seekRatio);
      if (wasEnded) { /* scrubbing an ended track plays from there */
        window.perivellePlayTrack(dockTrackFor(w), { toggle: false, refreshMeta: true });
      }
      return;
    }
    /* play / resume / retry / adopt an already-playing same-src
       track / start another work: toggle:false so adoption never
       pauses, refreshMeta so the floating player shows this work */
    var adopting = audio.getAttribute("src") === w.audio && !audio.paused && !audio.ended;
    if (sameOpen && audio.ended && seekRatio == null) {
      try { audio.currentTime = 0; } catch (e) { /* replay from the start */ }
    }
    lib.openId = String(id); lib.error = false; lib.ended = false;
    lib.openSrc = w.audio;
    lib.pendingSeek = seekRatio != null ? seekRatio : null;
    renderList("none");
    window.perivellePlayTrack(dockTrackFor(w), { toggle: false, refreshMeta: true });
    if (seekRatio != null && Number.isFinite(audio.duration) && audio.duration > 0 &&
        audio.getAttribute("src") === w.audio) {
      lib.pendingSeek = null;
      seekToRatio(seekRatio);
    }
    if (!adopting) maybeDecodePeaks(w);
  }
  /* the open work vanished (CMS delete / audio removed) or the
     floating player moved to another track: clear the row state.
     stopAudio pauses the dock only when it still holds this work,
     never a pool track that already took over. */
  function clearOpenWork(stopAudio, render) {
    var audio = libAudio();
    var wasSrc = lib.openSrc;
    lib.openId = ""; lib.playing = false; lib.error = false;
    lib.ended = false; lib.openSrc = ""; lib.pendingSeek = null;
    if (stopAudio && audio && wasSrc && audio.getAttribute("src") === wasSrc && !audio.paused) {
      audio.pause();
    }
    if (render !== false) renderList("none");
  }
  function bindLibrary() {
    if (lib.bound) return;
    var root = $("#worksLibrary"), audio = libAudio();
    if (!root || !audio) return;
    lib.bound = true;
    root.addEventListener("click", function (e) {
      var closest = function (sel) { return e.target.closest ? e.target.closest(sel) : null; };
      var cat = closest(".wlib-cat");
      if (cat) {
        if (lib.cat === cat.dataset.cat) return;
        lib.cat = cat.dataset.cat;
        renderCats(false); applyFilters(); return;
      }
      var chip = closest(".wlib-pchip");
      if (chip) {
        if (lib.producer === chip.dataset.producer) return;
        lib.producer = chip.dataset.producer;
        renderProducers(false); applyFilters(); return;
      }
      if (closest("#worksHeadPlay")) {
        var first = visibleWorks().filter(function (w) { return w.audio; })[0];
        if (first) toggleWork(first.id); /* none playable: honest no-op */
        return;
      }
      /* waveform click = seek; checked before the row toggle so it
         never pauses by accident. Another work starts from there. */
      var wave = closest("#worksRows .wlib-wave");
      if (wave) {
        var wrow = closest("#worksRows tr[data-playable=\"true\"]");
        if (wrow) {
          var rect = wave.getBoundingClientRect();
          var ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
          toggleWork(wrow.dataset.workId, Math.max(0, Math.min(1, ratio)));
        }
        return;
      }
      var row = closest("#worksRows tr[data-playable=\"true\"]");
      if (row) toggleWork(row.dataset.workId);
    });
    root.addEventListener("keydown", function (e) {
      var row = e.target.closest ? e.target.closest("#worksRows tr[data-playable=\"true\"]") : null;
      if (!row) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleWork(row.dataset.workId); return; }
      if (["ArrowDown", "ArrowUp", "Home", "End"].indexOf(e.key) < 0) return;
      var rows = $$("#worksRows tr[data-playable=\"true\"]"), i = rows.indexOf(row), next = null;
      if (e.key === "ArrowDown") next = rows[i + 1];
      else if (e.key === "ArrowUp") next = rows[i - 1];
      else if (e.key === "Home") next = rows[0];
      else next = rows[rows.length - 1];
      if (next) { e.preventDefault(); next.focus(); }
    });
    /* broken cover handling lives in the delegated cover-img
       load/error pair near coverArtHtml (all cover surfaces).
       The floating player is the only player: its audio events
       drive the Works row state. Shell listeners were registered
       first (script order), so by the time these run the dock
       already advanced its queue on ended / set dataset.error. */
    function dockSrc() { return audio.getAttribute("src") || ""; }
    audio.addEventListener("play", function () {
      var src = dockSrc();
      if (lib.openId && src === lib.openSrc) { setPlaying(true); return; }
      /* floating player moved on (next/prev/shuffle/Selected/
         Freebies): adopt the row when the sounding file is a work,
         otherwise clear the old row — one truthful now-playing */
      var w = lib.works.filter(function (x) { return x.audio && x.audio === src; })[0];
      if (w) {
        lib.openId = String(w.id); lib.openSrc = src;
        lib.error = false; lib.ended = false; lib.pendingSeek = null;
        setPlaying(true);
      } else if (lib.openId) {
        clearOpenWork(false, true);
      }
    });
    audio.addEventListener("pause", function () {
      if (!lib.openId || dockSrc() !== lib.openSrc) return;
      if (lib.ended || audio.ended) {
        lib.playing = false; lib.ended = true; syncPlayUI(); renderList("none"); return;
      }
      setPlaying(false);
    });
    /* ended: the shell already advanced into the BGM queue when it
       could (src changed, play event adopts/clears the row); only
       when the dock stayed on this work (empty/single pool) does
       the row settle ended — glyph back to play, waveform full,
       pressing the row restarts from zero (toggleWork) */
    audio.addEventListener("ended", function () {
      if (!lib.openId || dockSrc() !== lib.openSrc) return;
      lib.playing = false; lib.ended = true; syncPlayUI(); renderList("none");
    });
    audio.addEventListener("seeked", function () {
      if (lib.openId && dockSrc() === lib.openSrc && lib.ended &&
          Number.isFinite(audio.duration) && audio.currentTime < audio.duration - 0.05) {
        lib.ended = false; syncPlayUI(); renderList("none");
      }
    });
    audio.addEventListener("timeupdate", syncPlayUI);
    audio.addEventListener("loadedmetadata", function () {
      if (lib.openId && dockSrc() === lib.openSrc &&
          Number.isFinite(audio.duration) && audio.duration > 0) {
        lib.durations[lib.openId] = audio.duration;
        var openWork = workById(lib.openId);
        if (openWork && !openWork.duration) $$("[data-dur-for]").forEach(function (cell) {
          if (cell.getAttribute("data-dur-for") === lib.openId) cell.textContent = fmtTime(audio.duration);
        });
        if (lib.pendingSeek != null) {
          var ratio = lib.pendingSeek; lib.pendingSeek = null;
          try { audio.currentTime = ratio * audio.duration; } catch (e) { /* seek race */ }
        }
      }
      syncPlayUI();
    });
    /* broken audio (the Collab pattern): the shell retries once
       without CORS first (dataset.error stays false); only the
       final failure labels the row + floating player honestly */
    audio.addEventListener("error", function () {
      var dock = $("#pvAudioDock");
      if (!lib.openId || dockSrc() !== lib.openSrc) return;
      if (!dock || dock.dataset.error !== "true") return;
      lib.error = true; lib.playing = false; lib.ended = false;
      renderList("none");
    });
    /* src cleared/changed under the open work (pool emptied, work
       deleted): clear the row unless the new src is still it */
    audio.addEventListener("emptied", function () {
      if (lib.openId && dockSrc() !== lib.openSrc) clearOpenWork(false, true);
    });
    addEventListener("resize", function () {
      scrollActiveChipIntoStrip(true);
    });
    addEventListener("hashchange", function () {
      requestAnimationFrame(function () {
        scrollActiveChipIntoStrip(true); maybeEnter();
      });
    });
  }
  /* entrance stagger plays the first time Works is actually shown,
     not while the view is hidden behind another tab */
  function maybeEnter() {
    if (lib.entered || !lib.works.length) return;
    var root = $("#worksLibrary");
    if (!root || root.offsetParent === null) return;
    lib.entered = true;
    if (reducedMotion()) return;
    root.classList.add("wlib-enter");
    renderCats(true); renderProducers(true); renderList("enter");
  }
  /* a CMS refresh can delete or change the open work: never crash,
     never leave the floating player describing a different file
     than the one sounding. Deleted / audio removed -> row clears
     and the dock stops (ad-hoc track dropped, queue head loaded
     paused); audio_url changed -> switch file keeping the playing
     state and the proportional position; category moved out of
     BGM -> the sounding track becomes ad-hoc so the pool publish
     that follows preserves it; title/producer/category/cover
     changes refresh the dock meta without touching position.
     renderAll runs this BEFORE publishing the new BGM pool —
     publishing first dropped a sounding BGM work whose audio_url
     or category had just changed to a random queue head paused
     (CR ronde 1 MEDIUM) */
  function reconcileOpenWork() {
    if (!lib.openId) return;
    var w = workById(lib.openId);
    var audio = libAudio();
    if (!w || !w.audio) {
      var wasSrc = lib.openSrc;
      clearOpenWork(true, false);
      if (audio && wasSrc && audio.getAttribute("src") === wasSrc &&
          window.perivelleClearAdhocTrack) {
        window.perivelleClearAdhocTrack(wasSrc);
      }
      return;
    }
    if (!audio || !window.perivellePlayTrack) return;
    if (audio.getAttribute("src") !== lib.openSrc) return; /* dock moved on; events own the row */
    var wasPlaying = lib.playing && !lib.ended && !lib.error;
    /* still a pool file after this refresh? (BGM work or a Freebies
       duplicate of the same src) — if not, force ad-hoc so the
       publish preserves playback instead of evicting it */
    var poolSrcs = bgmPlaylistTracks(lib.works).map(function (t) { return t.src; });
    var forceAdhoc = poolSrcs.indexOf(w.audio) < 0;
    if (w.audio !== lib.openSrc) {
      /* preserve position proportionally in the new file (same work
         re-uploaded: ratio lands at the same musical point when
         durations differ slightly); error/ended starts from zero */
      var ratio = null;
      if (!lib.error && !lib.ended && Number.isFinite(audio.duration) && audio.duration > 0) {
        ratio = Math.max(0, Math.min(0.999, (audio.currentTime || 0) / audio.duration));
      }
      lib.openSrc = w.audio; lib.error = false; lib.ended = false; lib.pendingSeek = ratio;
      window.perivellePlayTrack(dockTrackFor(w),
        { toggle: false, refreshMeta: true, autoplay: wasPlaying, forceAdhoc: forceAdhoc });
      maybeDecodePeaks(w);
    } else {
      window.perivellePlayTrack(dockTrackFor(w),
        { toggle: false, refreshMeta: true, autoplay: wasPlaying, forceAdhoc: forceAdhoc });
    }
  }
  function renderCatalog(works) {
    bindLibrary();
    lib.works = works || [];
    reconcileOpenWork();
    normalizeLib();
    renderCats(false);
    renderProducers(false);
    renderList("none");
    maybeEnter();
  }
  function applyHashFilters() {
    var raw = (location.hash || "").slice(1);
    var q = raw.indexOf("?");
    var params = new URLSearchParams(q >= 0 ? raw.slice(q + 1) : "");
    lib.cat = params.get("service") || "";
    lib.producer = params.get("creator") || "";
  }
  window.perivelleApplyProducerFilter = function () {
    applyHashFilters();
    if (settings || cms) renderCatalog(unifiedWorks());
  };
  function applyFilters() {
    var params = new URLSearchParams();
    if (lib.cat) params.set("service", lib.cat);
    if (lib.producer) params.set("creator", lib.producer);
    history.pushState(null, "", "#portfolio" +
      (params.toString() ? "?" + params.toString() : ""));
    switchList();
  }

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
        badge.className = "scard-badge"; badge.textContent = window.PVText("services_bundle_badge", "★ BUNDLE");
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
          meta.push(window.PVText("services_delivery_chip", "DELIVERY ~{days} DAYS", { days: svc.estimated_delivery_days }));
        if (svc.included_revisions != null)
          meta.push(window.PVText(Number(svc.included_revisions) === 1 ? "services_revision_chip_one" : "services_revision_chip_many", Number(svc.included_revisions) === 1 ? "{count} REVISION INCLUDED" : "{count} REVISIONS INCLUDED", { count: svc.included_revisions }));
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
          priceNode0.textContent = window.PVText("services_starting_at", "STARTING AT ·") + " " + match.price;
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
        existingCta.textContent = window.PVText("services_start_commission", "Start commission");
        existingCta.setAttribute("aria-label", window.PVText("services_start_for_aria", "Start a commission for {title}", { title: title }));
      }
      if (!existingCta) {
        var cta = document.createElement("a");
        cta.className = "scard-cta";
        cta.href = "#commission-request";
        cta.setAttribute("data-drawer-open", "");
        cta.setAttribute("data-service-cta", "");
        cta.dataset.service = svc ? svc.service_id : orderTypeFor(title);
        cta.textContent = window.PVText("services_start_commission", "Start commission");
        cta.setAttribute("aria-label", window.PVText("services_start_for_aria", "Start a commission for {title}", { title: title }));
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
      var price = rawPrice ? window.PVText("services_starting_at", "STARTING AT \u00b7") + " " + rawPrice : window.PVText("services_contact_quote", "CONTACT FOR A QUOTE");
      var use = glanceShort(clean(svc.short_description) || clean(svc.description), 92);
      var items = arr(svc.deliverables).map(function (d) {
        return typeof d === "string" ? clean(d) : clean(d && (d.label || d.name || d.title));
      }).filter(Boolean).slice(0, 3).map(function (d) { return glanceShort(d, 78); });
      var hay = (name + " " + use + " " + items.join(" ")).toLowerCase();
      var fmt = "";
      if (/\bwav\b/.test(hay) && /\bmp3\b/.test(hay)) fmt = "WAV + MP3";
      else if (/\bwav\b/.test(hay)) fmt = "WAV";
      else if (/\bmp3\b/.test(hay)) fmt = "MP3";
      if (fmt && /seamless loop|loop-ready|loop ready/.test(hay)) fmt += " \u00b7 " + window.PVText("home_glance_loop_ready", "LOOP-READY");
      var details = (use ? '<span class="glance-use glance-sweep">' + esc(use) + "</span>" : "") +
        (items.length ? '<ul class="glance-items">' + items.map(function (d) {
          return '<li class="glance-sweep">' + esc(d) + "</li>"; }).join("") + "</ul>" : "");
      return '<a class="glance-spine" href="#services" style="--spine-c:' + colors[i % colors.length] +
        '" aria-label="' + esc(window.PVText("home_glance_aria_template", "{title}, {price}. View services", { title: name, price: price.toLowerCase() })) + '">' +
        '<span class="glance-art" aria-hidden="true"><span class="glance-disc"></span>' +
        '<span class="glance-wave"></span><span class="glance-ghost">' + starSvg(i) + "</span></span>" +
        '<span class="glance-spine-body">' +
        '<span class="glance-track">' + starSvg(0) + ' ' + esc(window.PVText("home_glance_kicker", "TRACK \u00b7 PERIVELLE")) + '</span>' +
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
    var lede = $("[data-team-lede]");
    /* Stage 2B2 priority: published content_studio > legacy
       site_identity > static default below. A published null is an
       explicit reset and must not fall through to the legacy value. */
    var studioContent = settings && settings.content_studio;
    var cmsLede = studioContent && typeof studioContent === "object" &&
        "lede_studio" in studioContent
      ? clean(studioContent.lede_studio)
      : (settings && settings.site_identity ? clean(settings.site_identity.lede_studio) : "");
    if (lede) lede.textContent = cmsLede && cmsLede.length <= 200 ? cmsLede : "Different styles. Different stories. One studio.";
    if (grid && prods.length) {
      grid.innerHTML = prods.map(function (p, idx) {
        var tags = arr(p.tags).map(clean).filter(Boolean);
        var bio = clean(p.bio), role = clean(p.role), photo = safeHttps(p.photo);
        var avatar = photo
          ? '<div class="team-avatar"><img src="' + esc(photo) + '" alt="' + esc(window.PVText("studio_portrait_alt", "{name}, producer portrait", { name: p.name })) + '" loading="lazy"></div>'
          : '<div class="team-avatar"><span class="team-initial" aria-hidden="true">' +
            esc(clean(p.name).charAt(0).toUpperCase() || "?") + "</span></div>";
        return '<article class="team-card person panel' + (bio ? " has-bio" : "") +
          '" data-producer-id="' + esc(p.id) + '" tabindex="0" role="button" aria-label="' + esc(window.PVText("studio_open_profile_aria", "Open {name} profile", { name: p.name })) + '">' +
          '<div class="team-session-head" aria-hidden="true"><span>' + starSvg(idx) + ' ' + esc(window.PVText("studio_session_producer", "SESSION · PRODUCER")) + '</span><span class="tick">| | | |</span></div>' +
          avatar +
          '<div class="team-info"><h3>' + esc(p.name) + "</h3>" +
          (role ? '<p class="eyebrow role">' + esc(role.toUpperCase()) + "</p>" : "") + "</div>" +
          (tags.length ? '<p class="tags team-tags">' + tags.map(function (t) { return "<span>" + esc(t) + "</span>"; }).join(" · ") + "</p>" : "") +
          (bio ? '<p class="bio team-bio">' + esc(bio) + "</p>"
               : '<p class="team-placeholder">' + esc(window.PVText("studio_profile_preparation", "Profile in preparation")) + '</p>') +
          "</article>";
      }).join("");
      window.PVOC?.gallery(grid, prods);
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
    var initial = esc((item.title || "P").trim().charAt(0).toUpperCase() || "P");
    var cover = (item.cover && !lib.brokenCovers[item.cover])
      ? '<span class="freebie-cover freebie-cover-wrap" aria-hidden="true">' +
        '<span class="freebie-cover-fallback">' + initial + "</span>" +
        '<img class="cover-img" src="' + esc(item.cover) + '" data-cover-src="' + esc(item.cover) +
        '" alt="" loading="lazy" width="48" height="48"></span>'
      : '<span class="freebie-cover freebie-cover-fallback" aria-hidden="true">' + initial + "</span>";
    var meta = item.released
      ? esc(item.artist)
      : esc(item.artist) + ' · <span class="freebie-teaser">' + esc(window.PVText("freebies_preview_available", "Preview available")) + ' · ' + esc(window.PVText("freebies_download_opens", "Download opens {date}", { date: formatDate(item.release_date) })) + "</span>";
    return '<article class="freebie-track' + (item.latest ? " is-latest" : "") + (item.released ? "" : " is-scheduled") +
      '" data-freebie-key="' + esc(item.key) + '" data-category="' + esc(item.category) + '" style="--i:' + idx + '">' +
      '<button class="freebie-index" type="button" data-freebie-play aria-label="' + esc(window.PVText("player_play_title_aria", "Play {title}", { title: item.title })) + '">' +
        '<span class="freebie-num">' + starSvg(idx) + '</span>' +
        '<span class="freebie-play-icon" aria-hidden="true">' + PLAY_SVG + '</span>' +
        '<span class="freebie-eq" aria-hidden="true"><i></i><i></i><i></i></span></button>' +
      cover +
      '<div class="freebie-main"><b>' + esc(item.title) + (item.latest ? ' <span class="freebie-latest">' + esc(window.PVText("freebies_latest_badge", "LATEST")) + '</span>' : "") + "</b>" +
        "<small>" + meta + "</small>" +
        (item.description ? '<p class="freebie-desc">' + esc(item.description) + "</p>" : "") +
      "</div>" +
      '<span class="freebie-cat">' + esc(item.categoryLabel) + "</span>" +
      '<button class="freebie-wave" type="button" data-freebie-wave role="slider" aria-label="' + esc(window.PVText("freebies_seek_aria", "Seek in {title}", { title: item.title })) +
        '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="0:00">' + freebieWaveHTML(item) + "</button>" +
      '<span class="freebie-duration" data-freebie-duration>' + esc(freebieFmt(freebiesState.durations[item.key])) + "</span>" +
      (item.released
        ? '<a class="freebie-download" href="' + esc(item.downloadUrl) + '" download aria-label="' + esc(window.PVText("freebies_download_aria", "Download {title}", { title: item.title })) + '">↓<span>' + esc(window.PVText("freebies_download_button", "Download")) + '</span></a>'
        : '<span class="freebie-download is-disabled" aria-disabled="true" title="' + esc(window.PVText("freebies_download_opens", "Download opens {date}", { date: formatDate(item.release_date) })) + '">↓<span>' + esc(window.PVText("freebies_soon_button", "Soon")) + '</span></span>') +
      (item.usage_note
        ? '<details class="freebie-usage"><summary>' + esc(window.PVText("freebies_usage_notes", "Usage notes")) + '</summary><p>' + esc(item.usage_note) + "</p></details>"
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
      if (btn && item) btn.setAttribute("aria-label", window.PVText(active && playing ? "player_pause_title_aria" : "player_play_title_aria", active && playing ? "Pause {title}" : "Play {title}", { title: item.title }));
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
        else window.perivellePlayTrack({ title: item.title, artist: item.artist, src: item.previewUrl, cover: item.cover, category: item.categoryLabel || "Freebies" });
      }
    } else {
      window.perivellePlayTrack({ title: item.title, artist: item.artist, src: item.previewUrl, cover: item.cover, category: item.categoryLabel || "Freebies" });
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
    var categories = { bgm: window.PVText("freebies_category_bgm", "BGM"), "sound-alerts": window.PVText("freebies_category_alerts", "Sound Alerts"), stinger: window.PVText("freebies_category_stinger", "Stinger") };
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
          key: clean(item.id) || ("freebie-" + idx), id: item.id, title: clean(item.title) || window.PVText("freebies_untitled", "Untitled"),
          artist: clean(item.artist) || window.PVText("player_artist_default", "Perivelle Studio"), category: item.category,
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

    /* header collage from real covers only; brand icon fallback
       stays/restores when no usable cover remains. Known-broken
       covers are skipped (session memory), pending/broken ones
       stay invisible over the gradient, never a broken icon. */
    var collage = $("#freebiesCollage");
    var covers = items.map(function (i) { return i.cover; })
      .filter(function (src) { return src && !lib.brokenCovers[src]; }).slice(0, 4);
    if (collage && covers.length) {
      if (!collage.getAttribute("data-brand-src")) {
        var brandImg = collage.querySelector("img[data-identity-img]");
        if (brandImg) collage.setAttribute("data-brand-src", brandImg.getAttribute("src") || "");
      }
      collage.classList.toggle("is-collage", covers.length > 1);
      collage.innerHTML = covers.map(function (src) {
        return '<img class="cover-img" src="' + esc(src) + '" data-cover-src="' + esc(src) +
          '" alt="" loading="lazy" width="168" height="168">';
      }).join("");
    } else if (collage && collage.querySelector("img[data-cover-src]")) {
      collage.innerHTML = "";
      collage.classList.remove("is-collage");
      syncCollage(collage);
    }
    var presentCats = Object.keys(categories).filter(function (c) {
      return items.some(function (i) { return i.category === c; });
    });
    if (meta) meta.textContent = items.length
      ? window.PVText("freebies_count_template", "{count} {unit} · {categories} · Perivelle Studio", {
          count: items.length,
          unit: window.PVText(items.length === 1 ? "freebies_count_unit_one" : "freebies_count_unit_many", items.length === 1 ? "track" : "tracks"),
          categories: presentCats.map(function (c) { return categories[c]; }).join(" · ")
        })
      : "";
    if (chips) {
      chips.hidden = presentCats.length < 2;
      chips.innerHTML = '<span class="freebies-chip-pill" aria-hidden="true"></span>' +
        ["all"].concat(presentCats).map(function (c) {
          return '<button class="freebies-chip" type="button" data-filter="' + esc(c) + '" aria-pressed="false">' +
            esc(c === "all" ? window.PVText("freebies_all_category", "All") : categories[c]) + "</button>";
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
      emptyTitle.textContent = window.PVText("freebies_no_drops_title", "No drops yet.");
      emptyText.textContent = window.PVText("freebies_empty_text", "The first free drop is on its way, check back soon.");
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
    scanCoverImgs(grid);
    scanCoverImgs(collage);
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
    $("[data-tos-title]").textContent = clean(terms.title) || window.PVText("license_terms_of_service", "Terms of Service");
    $("[data-tos-version]").textContent = window.PVText("license_version_prefix", "Version") + " " + terms.version_number +
      (terms.effective_at ? " · " + window.PVText("license_effective_prefix", "Effective") + " " + new Date(terms.effective_at).toLocaleDateString() : "");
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
    var jumps = $$("[data-faq-jump]", root);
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
      jumps.forEach(function (j) {
        var target = document.getElementById(j.getAttribute("data-faq-jump"));
        j.disabled = !target || target.hidden;
      });
      resetTopic();
      emptyEl.hidden = shown > 0;
      countEl.textContent = term ? window.PVText("faq_count_filtered_template", "{shown} of {count} questions", { shown: shown, count: items.length }) : window.PVText("faq_count_template", "{count} questions", { count: items.length });
    }
    window.perivelleApplyFaqSearch = applySearch;
    if (input) {
      input.addEventListener("input", applySearch);
      clearBtn.addEventListener("click", function () { input.value = ""; applySearch(); input.focus(); });
    }
    function markJump(id) {
      jumps.forEach(function (j) {
        if (j.getAttribute("data-faq-jump") === id) j.setAttribute("aria-current", "true");
        else j.removeAttribute("aria-current");
      });
    }
    /* Use the same reference line for topic jumps and manual scrolling.
       Only extend a short page when a requested jump needs the space. */
    var groups = $$(".faq-group", root), faqFrame = 0;
    var main = $(".faq-main", root), extra = 0, pinned = null;
    function topicTop() {
      return parseFloat(getComputedStyle(root).getPropertyValue("--topic-top")) || 0;
    }
    function setExtra(px) {
      if (extra === px) return;
      extra = px;
      main.style.paddingBottom = px ? px + "px" : "";
      var lenis = window.__perivelleLenis;
      if (lenis && lenis.resize) lenis.resize();
    }
    function syncTopic() {
      faqFrame = 0;
      if (!root.getClientRects().length) { pinned = null; setExtra(0); return; }
      var line = topicTop(), active = null, last = null;
      var end = document.documentElement.scrollHeight - window.innerHeight;
      var atEnd = window.scrollY >= end - 1 && window.scrollY > 0;
      if (pinned && !pinned.hidden && Math.abs(pinned.getBoundingClientRect().top - line) <= 1) {
        markJump(pinned.id);
        return;
      }
      pinned = null;
      if (extra && window.scrollY < end - extra - 1) setExtra(0);
      groups.forEach(function (group) {
        if (group.hidden) return;
        last = group;
        if (!active || group.getBoundingClientRect().top <= line + 1) active = group;
      });
      if (atEnd && !extra) active = last;
      markJump(active ? active.id : "");
    }
    function queueTopic() {
      if (!faqFrame) faqFrame = requestAnimationFrame(syncTopic);
    }
    function resetTopic() { pinned = null; setExtra(0); queueTopic(); }
    jumps.forEach(function (j) {
      j.addEventListener("click", function () {
        var el = document.getElementById(j.getAttribute("data-faq-jump"));
        if (!el || el.hidden) return;
        var y = Math.max(0, window.scrollY + el.getBoundingClientRect().top - topicTop());
        var limit = document.documentElement.scrollHeight - window.innerHeight - extra;
        setExtra(Math.max(0, Math.ceil(y - limit)));
        pinned = el;
        var lenis = window.__perivelleLenis;
        if (lenis && !reducedFaq) lenis.scrollTo(y, { immediate: true });
        else window.scrollTo({ top: y, behavior: "instant" });
        markJump(el.id);
      });
    });
    window.addEventListener("scroll", queueTopic, { passive: true });
    window.addEventListener("resize", resetTopic);
    window.addEventListener("hashchange", resetTopic);
    if (window.ResizeObserver) new ResizeObserver(queueTopic).observe(root);
    queueTopic();
    if (input) applySearch();
  })();

  /* ---------- bottom player: every uploaded BGM, shuffled ----------
     Owner 2026-12-21: the bottom player plays only BGM and
     Freebies audio, in random order ("hanya memutar audio bgm dan
     freebies"). Pool = published Works in a BGM category with an
     audio_url (other Works categories never enter) + every
     published Freebie with audio, any category (preview_url, else
     download_url). The
     shell dedupes by URL/title and shuffles (Fisher-Yates); the old
     studio_settings audio_player track list is no longer the
     source, only its enabled flag is honoured. Titles/producers are
     passed as plain strings and written with textContent in the
     shell, covers/srcs pass safeHttps here and again there. */
  function isBgmWork(work) {
    return /bgm|background/i.test(work.catName || "") || /bgm/i.test(String(work.catId || ""));
  }
  function bgmPlaylistTracks(works) {
    var out = [];
    (works || []).forEach(function (w) {
      if (!w.audio || !isBgmWork(w)) return;
      out.push({ id: "work:" + w.id, title: w.title, artist: producerNames(w) || window.PVText("player_artist_default", "Perivelle Studio"), src: w.audio, cover: w.cover, category: w.catName || "BGM" });
    });
    arr(settings && settings.freebies).forEach(function (item) {
      if (!item || item.published !== true) return; /* all Freebies categories */
      var src = safeHttps(item.preview_url) || safeHttps(item.download_url);
      if (!src) return;
      var freebieCats = { bgm: window.PVText("freebies_category_bgm", "BGM"), "sound-alerts": window.PVText("freebies_category_alerts", "Sound Alerts"), stinger: window.PVText("freebies_category_stinger", "Stinger") };
      out.push({ id: item.id ? "freebie:" + item.id : "", title: clean(item.title) || window.PVText("freebies_untitled", "Untitled"), artist: clean(item.artist) || window.PVText("player_artist_default", "Perivelle Studio"),
        src: src, cover: safeHttps(item.cover_url),
        category: clean(item.categoryLabel) || freebieCats[clean(item.category)] || "Freebies" });
    });
    return out;
  }
  function publishBgmPlaylist(works) {
    if (!window.perivelleSetBgmPlaylist) return;
    var playerSetting = settings && settings.audio_player;
    window.perivelleSetBgmPlaylist({
      enabled: !(playerSetting && playerSetting.enabled === false),
      tracks: bgmPlaylistTracks(works)
    });
  }

  /* ---------- render orchestration ---------- */
  function renderAll() {
    var works = unifiedWorks();
    /* catalog (with open-work reconcile) BEFORE the pool publish:
       reconcile switches a sounding work to its new audio_url /
       ad-hoc status first, then the publish preserves it by src
       or ad-hoc status. Publishing first evicted a BGM work whose
       audio_url or category had just changed (CR ronde 1 MEDIUM) */
    applyHashFilters();
    renderCatalog(works);
    publishBgmPlaylist(works);
    renderSelected(works);
    decorateServices();
    requestCalmStack();
    renderServicesGlance();
    renderTeam();
    applyMirrors();
    renderTos();
    if (settings && arr(settings.freebies).length) window.perivelleRenderFreebies(settings.freebies);
  }
  document.addEventListener("perivelle-public-cms-ready", function (e) { cms = e.detail || cms; cmsLoaded = true; });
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
    cms = window.perivellePublicCmsData || cms; if (cms) cmsLoaded = true;
    renderAll();
  }
})();
