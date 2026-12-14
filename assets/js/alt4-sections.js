/* Perivelle Alt 4 sections (Task B) — fills the shell slots from the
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
    "lore music": "Music for the story behind the stream."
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
        '<a href="#commission-request" data-drawer-open>Commission something like this ↗</a></div></div></article>';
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

  /* live portfolioEmbed: safe YouTube/Vimeo -> nocookie/player embed URL */
  function embedUrl(value) {
    try {
      var u = new URL(String(value || ""));
      if (u.protocol !== "https:") return "";
      var host = u.hostname.toLowerCase(), id = "", m = null;
      if (host === "youtu.be") {
        id = u.pathname.split("/").filter(Boolean)[0] || "";
        return id ? "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?rel=0&playsinline=1&iv_load_policy=3" : "";
      }
      if (["youtube.com", "www.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].indexOf(host) > -1) {
        if (u.pathname === "/watch") {
          id = u.searchParams.get("v") || "";
          return id ? "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?rel=0&playsinline=1&iv_load_policy=3" : "";
        }
        m = u.pathname.match(/^\/(?:embed|shorts)\/([A-Za-z0-9_-]+)/);
        return m ? "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(m[1]) + "?rel=0&playsinline=1&iv_load_policy=3" : "";
      }
      if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].indexOf(host) > -1) {
        id = u.pathname.split("/").filter(Boolean).pop() || "";
        return /^\d+$/.test(id) ? "https://player.vimeo.com/video/" + id : "";
      }
      return "";
    } catch (e) { return ""; }
  }
  /* Card media frame (owner 2026-12-14: old UI showed the embedded
     video on each card): a work with a YouTube/Vimeo embed URL from
     the admin CMS (works.video_url) shows that video in the card's
     16/9 media frame; works without one keep cover/gradient + title.
     loading=lazy keeps offscreen iframes from loading until near the
     viewport; a broken/private video errors inside the fixed frame. */
  function cardMedia(work, i, cls, tag) {
    var src = embedUrl(work.video);
    if (src) {
      return '<div class="' + cls + ' g' + ((i || 0) % 3 + 1) + ' has-video">' +
        '<iframe src="' + esc(src) + '" title="Video preview of ' + esc(work.title) +
        '" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
        ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>' +
        (tag || "") + "</div>";
    }
    return '<div class="' + cls + ' g' + ((i || 0) % 3 + 1) + '">' +
      (work.cover ? '<img src="' + esc(work.cover) + '" alt="" loading="lazy">' : "") +
      "<span>" + esc(work.title) + "</span>" + (tag || "") + "</div>";
  }
  /* ---------- Works catalog + filters + featured portfolio ----------
     Batch item 5 (owner 2026-12-14): OLD arrangement (intro panel,
     two filter bars, section label, featured panel, category group
     panels in a grid with media cards) skinned in Alt 4 tokens.
     Functions unchanged: hash-synced filters, expandable detail
     (description/video/credits/commission), play drives player bar. */
  function workCard(w, i) {
    var meta = ["CATEGORY — " + w.catName.toUpperCase()];
    if (w.duration) meta.push("DURATION — " + w.duration);
    if (creditLine(w)) meta.push("CREDITS — " + creditLine(w));
    meta.push("FORMAT — WAV + MP3");
    /* embed lives on the card media frame; Details keeps only the
       non-embed paths (direct video file, external watch link) so
       the same video never renders twice */
    var video = "";
    if (w.video && !embedUrl(w.video)) {
      video = /\.(mp4|webm)(\?|$)/i.test(w.video)
        ? '<video controls preload="none" src="' + esc(w.video) + '"' + (w.cover ? ' poster="' + esc(w.cover) + '"' : "") + ' aria-label="Video preview of ' + esc(w.title) + '"></video>'
        : '<p><a href="' + esc(w.video) + '" target="_blank" rel="noopener noreferrer" style="color:var(--pink);font-weight:700">Watch the video ↗</a></p>';
    }
    var media = cardMedia(w, i, "wcard-media film",
      w.featured ? '<span class="tag feat">★ FEATURED</span>' : "");
    /* play and expand are sibling real buttons (keyboard accessible) */
    return '<article class="wcard witem panel">' + media +
      '<div class="wcard-body"><p class="wcard-cat">' + esc(w.catName.toUpperCase()) +
      (w.duration ? " · " + esc(w.duration) : "") + "</p>" +
      "<b>" + esc(w.title) + "</b>" +
      (w.desc ? "<p>" + esc(w.desc) + "</p>" : "") +
      (creditLine(w) ? '<p class="credits-line">Credits: ' + esc(creditLine(w)) + "</p>" : "") +
      '<div class="wcard-actions">' +
      (w.audio ? playBtn(w) : '<span class="pbtn" aria-hidden="true" style="opacity:.35">▶</span>') +
      '<button class="wexpand" type="button" data-expand aria-expanded="false" aria-label="Show details for ' + esc(w.title) + '">Details<span class="chev" aria-hidden="true">›</span></button>' +
      "</div>" +
      '<div class="wdetail">' + video +
      '<div class="meta">' + meta.map(esc).join("<br>") + "</div>" +
      '<a class="btn" href="#commission-request" data-drawer-open>Commission something like this ↗</a></div>' +
      "</div></article>";
  }
  function renderFilters(cats, prods) {
    var svcBox = $("#portfolioServiceFilters .portfolio-filter-links");
    var artBox = $("#portfolioArtistFilters .portfolio-filter-links");
    if (svcBox) {
      svcBox.innerHTML =
        '<button class="chip' + (!filters.service ? " on" : "") + '" type="button" data-filter-service=""' + (!filters.service ? ' aria-current="true"' : "") + '>All services</button>' +
        cats.map(function (c) {
          return '<button class="chip' + (filters.service === String(c.id) ? " on" : "") + '" type="button" data-filter-service="' + esc(c.id) + '"' + (filters.service === String(c.id) ? ' aria-current="true"' : "") + ">" + esc(c.name) + "</button>";
        }).join("");
    }
    if (artBox) {
      artBox.innerHTML =
        '<button class="chip' + (!filters.creator ? " on" : "") + '" type="button" data-filter-creator=""' + (!filters.creator ? ' aria-current="true"' : "") + '>All artists</button>' +
        prods.map(function (p) {
          return '<button class="chip' + (filters.creator === String(p.id) ? " on" : "") + '" type="button" data-filter-creator="' + esc(p.id) + '"' + (filters.creator === String(p.id) ? ' aria-current="true"' : "") + ">" + esc(p.name) + "</button>";
        }).join("");
    }
  }
  function renderCatalog(works) {
    var box = $("[data-catalog]"); if (!box) return;
    var cats = categories(), prods = producers();
    renderFilters(cats, prods);
    var label = $("#worksCollectionsLabel");
    if (label && cats.length) {
      label.textContent = "01–" + ("0" + cats.length).slice(-2) + " / COLLECTIONS";
    }
    /* featured portfolio block (live function) */
    var featSection = $("#featuredPortfolio"), featGrid = $("#featuredPortfolioGrid");
    var featured = works.filter(function (w) { return w.featured; });
    if (featSection && featGrid) {
      featSection.hidden = !featured.length;
      featGrid.innerHTML = featured.map(function (w, i) {
        return '<article class="featured-card panel">' + cardMedia(w, i, "film") +
          '<div class="fb"><span class="cat" style="font-family:var(--mono);font-size:10px;letter-spacing:.18em;color:var(--pink)">' +
          esc(w.catName.toUpperCase()) + ' <span class="feat">★ FEATURED</span></span><b>' + esc(w.title) + "</b>" +
          (w.desc ? "<p>" + esc(w.desc) + "</p>" : "") +
          '<div class="frow" style="display:flex;align-items:center;gap:14px;margin-top:14px">' + playBtn(w) +
          '<a href="#commission-request" data-drawer-open style="color:var(--pink);font-weight:700;font-size:13px">Commission something like this ↗</a></div></div></article>';
      }).join("");
    }
    var visible = works.filter(function (w) {
      if (filters.service && String(w.catId) !== filters.service) return false;
      if (filters.creator && !w.credits.some(function (c) { return String(c.id) === filters.creator; })) return false;
      return true;
    });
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
    if (!works.length) {
      box.innerHTML = '<p class="wempty">The catalogue is being updated. Check back soon — or <a href="#commission-request" data-drawer-open>commission the first frame</a>.</p>';
      return;
    }
    /* Scrollable category panel (owner 2026-12-14, old-UI behaviour):
       cards scroll inside the bounded .wgroup-cards rail (CSS) instead
       of stretching the panel. Multi-card rails are keyboard-focusable
       regions with data-lenis-prevent so Lenis does not hijack wheel
       scrolling, plus the old "Scroll to explore" hint (only when a
       category has multiple works; fades once scrolled, as before). */
    function groupPanel(title, note, num, cardsHtml, count) {
      var scrollable = count > 1;
      return '<section class="wgroup panel"><h3 class="wgroup-title">' + esc(title) +
        '<span class="wgroup-no">' + num + " / COLLECTION</span></h3>" +
        (note ? '<p class="wgroup-note">' + esc(note) + "</p>" : "") +
        '<div class="wgroup-cards"' +
        (scrollable
          ? ' data-scroll-rail tabindex="0" role="region" data-lenis-prevent' +
            ' aria-label="' + esc(title) + ' works, scrollable list"'
          : "") +
        ">" + cardsHtml + "</div>" +
        (scrollable
          ? '<div class="wscroll-hint" aria-hidden="true">' +
            '<span class="wscroll-hint-icon">↓</span><span>Scroll to explore</span></div>'
          : "") +
        "</section>";
    }
    var groups = [];
    cats.forEach(function (cat, i) {
      if (filters.service && String(cat.id) !== filters.service) return;
      var inCat = visible.filter(function (w) { return String(w.catId) === String(cat.id); });
      var note = CHAPTER_NOTES[cat.name.toLowerCase()] || "";
      var cards = inCat.length ? inCat.map(workCard).join("")
        : '<p class="wempty">No showcase work in this collection yet' +
          (cat.name.toLowerCase() === "sound alerts" ? " — the free alerts on the freebies shelf are the place to hear one" : "") +
          ". New works land here as they are released.</p>";
      groups.push(groupPanel(cat.name, note, ("0" + (i + 1)).slice(-2), cards, inCat.length));
    });
    /* works whose category is not in the category list still show */
    var known = {}; cats.forEach(function (c) { known[String(c.id)] = true; });
    var orphans = visible.filter(function (w) { return !known[String(w.catId)]; });
    if (orphans.length && !filters.service) {
      groups.push(groupPanel("More Works", "", "✦", orphans.map(workCard).join(""), orphans.length));
    }
    box.innerHTML = groups.length
      ? '<div class="wcategory-list">' + groups.join("") + "</div>"
      : '<p class="wempty">No works match this filter yet.</p>';
    /* old-UI hint behaviour: fade "Scroll to explore" once the rail
       has scrolled past 24px, bring it back at the top */
    box.querySelectorAll("[data-scroll-rail]").forEach(function (rail) {
      var hint = rail.parentElement.querySelector(".wscroll-hint");
      if (hint) {
        rail.addEventListener("scroll", function () {
          hint.classList.toggle("is-hidden", rail.scrollTop > 24);
        }, { passive: true });
      }
      /* No scroll trap: data-lenis-prevent stops Lenis hijacking wheel
         inside the rail, but it also blocks chaining at the ends.
         Forward wheel deltas at the top/bottom edge to the page. */
      rail.addEventListener("wheel", function (e) {
        var delta = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? rail.clientHeight : 1);
        var atTop = rail.scrollTop <= 0 && delta < 0;
        var atBottom = rail.scrollTop + rail.clientHeight >= rail.scrollHeight - 1 && delta > 0;
        if (!atTop && !atBottom) return;
        e.preventDefault();
        var lenis = window.__perivelleLenis;
        if (lenis && lenis.scrollTo) lenis.scrollTo(window.scrollY + delta, { duration: 0.6 });
        else window.scrollBy(0, delta);
      }, { passive: false });
    });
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
  document.addEventListener("click", function (e) {
    var clear = e.target.closest && e.target.closest("[data-clear-filters]");
    if (clear) {
      filters.service = ""; filters.creator = "";
      history.pushState(null, "", "#portfolio");
      renderCatalog(unifiedWorks());
      return;
    }
    var chip = e.target.closest && e.target.closest("[data-filter-service],[data-filter-creator]");
    if (!chip) return;
    if (chip.hasAttribute("data-filter-service")) filters.service = chip.dataset.filterService;
    if (chip.hasAttribute("data-filter-creator")) filters.creator = chip.dataset.filterCreator;
    var params = new URLSearchParams();
    if (filters.service) params.set("service", filters.service);
    if (filters.creator) params.set("creator", filters.creator);
    var hash = "#portfolio" + (params.toString() ? "?" + params.toString() : "");
    history.pushState(null, "", hash);
    renderCatalog(unifiedWorks());
  });

  /* ---------- services cards decoration (CMS cards from public-cms.js) ----------
     Revision batch item 8 (owner 2026-12-14: Services tab must look
     professional, and not plain; addendum 10:41: the sticky-stack
     card animation stays). Every card is normalised to one
     composition — spectrum motif, name, summary, deliverables
     checklist, delivery/revision meta, structured price, actions —
     whether it came from the CMS or the static fallback. */
  function orderTypeFor(name) {
    var n = clean(name).toLowerCase();
    if (/bundle/.test(n)) return "VTuber Debut Bundle";
    if (/alert/.test(n)) return "Sound Alerts";
    if (/stinger|jingle/.test(n)) return "Stream Stinger";
    if (/cover/.test(n)) return "Instrumental Cover";
    if (/lore|cinematic/.test(n)) return "Lore / Cinematic Music";
    if (/original|og song|song/.test(n)) return "Original Song (OG Song)";
    if (/bgm|background/.test(n)) return "Custom BGM";
    return "Other custom audio";
  }
  /* site-enhancements.js (live-original, loads after this file) injects a
     legacy a.service-request into the first static service cards, with a
     preselect order that no longer matches card order. Every card already
     carries its own correctly-preselected drawer CTA, so the legacy link
     is always a duplicate here — remove it in every path (CMS success
     already removed it via public-cms.js; total/partial failure did not). */
  function stripLegacyServiceRequests() {
    $$("[data-services-grid] a.service-request").forEach(function (a) { a.remove(); });
  }
  /* deferred scripts all run before DOMContentLoaded, so this also catches
     injection that lands after decorateServices() has already run */
  document.addEventListener("DOMContentLoaded", stripLegacyServiceRequests);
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
      if (isBundle) card.classList.add("bundle");
      /* redundant numbering retires: ghost numeral + "SERVICE 0N" eyebrow
         (public-cms.js rewrites the eyebrow on every render, so remove
         it here, after that render) */
      $$(".no, p.eyebrow", card).forEach(function (el) { el.remove(); });
      /* unwrap legacy static wrappers if any survive */
      $$(".scard-main, .pr, .cta", card).forEach(function (wrap) {
        while (wrap.firstChild) wrap.parentNode.insertBefore(wrap.firstChild, wrap);
        wrap.remove();
      });
      /* spectrum motif: the card's music-design signature, a row of
         frequency bars in the Alt 4 gradient (pure CSS, aria-hidden) */
      if (!card.querySelector(".scard-spectrum")) {
        var spec = document.createElement("div");
        spec.className = "scard-spectrum"; spec.setAttribute("aria-hidden", "true");
        spec.innerHTML = "<i></i>".repeat(12);
        var art = card.querySelector(".service-art");
        if (art && art.nextSibling) card.insertBefore(spec, art.nextSibling);
        else card.insertBefore(spec, card.firstChild);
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
        existingCta.textContent = "Start commission ↗";
        existingCta.setAttribute("aria-label", "Start a commission for " + title);
      }
      if (!existingCta) {
        var cta = document.createElement("a");
        cta.className = "scard-cta";
        cta.href = "#commission-request";
        cta.setAttribute("data-drawer-open", "");
        cta.setAttribute("data-service-cta", "");
        cta.dataset.service = svc ? svc.service_id : orderTypeFor(title);
        cta.textContent = "Start commission ↗";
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


  /* ---------- Home Services compact index (preview, not the stack) ---------- */
  function renderServicesGlance() {
    var box = $("[data-services-glance]"); if (!box) return;
    var rows = [];
    var cmsServices = arr(settings && settings.cms_services).slice()
      .sort(function (a, b) { return Number(a.display_order || 0) - Number(b.display_order || 0); });
    if (cmsServices.length) {
      var prices = {};
      arr(settings.service_prices).forEach(function (p) { prices[clean(p.name)] = clean(p.price); });
      rows = cmsServices.map(function (svc) {
        var price = prices[clean(svc.name)] ||
          (svc.starting_price == null ? "" : (svc.currency || "USD") + " " + svc.starting_price);
        return { name: clean(svc.name), price: price ? "STARTING AT · " + price : "CONTACT FOR A QUOTE" };
      }).filter(function (r) { return r.name; });
    }
    if (!rows.length) return; /* static fallback index stays */
    box.innerHTML = rows.map(function (r) {
      return '<a class="glance-row" href="#services"><span>' + esc(r.name) + "</span><small>" +
        esc(r.price) + '</small><span aria-hidden="true">→</span></a>';
    }).join("");
  }

  /* ---------- team triptych + avatar strip ---------- */
  function renderTeam() {
    var prods = producers();
    var grid = $("[data-team-grid]");
    if (grid && prods.length) {
      grid.innerHTML = prods.map(function (p) {
        var tags = arr(p.tags).map(clean).filter(Boolean);
        var lvl = Math.min(100, 30 + tags.length * 15);
        return '<article class="team-card person panel" data-producer-id="' + esc(p.id) + '" tabindex="0" role="button" aria-label="Open ' + esc(p.name) + ' profile">' +
          '<div class="team-avatar"><img src="' + esc(safeHttps(p.photo) || "pfp.webp") + '" alt="' + esc(p.name) + ' — producer portrait" loading="lazy" onerror="this.onerror=null;this.src=\'pfp.webp\'"></div>' +
          '<div class="team-info"><h3>' + esc(p.name) + '</h3><p class="eyebrow role">' + esc(clean(p.role).toUpperCase() || "MUSIC PRODUCER") + "</p></div>" +
          '<div class="lvl" aria-hidden="true"><i style="width:' + lvl + '%"></i></div>' +
          (tags.length ? '<p class="tags team-tags">' + tags.map(function (t) { return "<span>" + esc(t) + "</span>"; }).join(" · ") + "</p>" : "") +
          '<p class="bio team-bio">' + esc(clean(p.bio) || "Biography coming soon.") + "</p></article>";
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

  /* ---------- freebies singles (override shell row render: player bar, no per-row audio) ---------- */
  window.perivelleRenderFreebies = function (entries) {
    var categories = { bgm: "BGM", "sound-alerts": "Sound Alerts", stinger: "Stinger" };
    var grid = $("#freebiesGrid"), listHead = $("#freebiesListHead"), count = $("#freebiesCount");
    var empty = $("#freebiesEmpty"), emptyTitle = $("#freebiesEmptyTitle"), emptyText = $("#freebiesEmptyText");
    if (!grid || !empty) return;
    grid.classList.add("singles");
    var now = new Date();
    var today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    var items = arr(entries)
      .filter(function (item) { return item && item.published === true && categories[item.category] && safeHttps(item.download_url); })
      .slice()
      .sort(function (a, b) { return String(b.release_date || "").localeCompare(String(a.release_date || "")); });
    var latest = items.filter(function (i) { return String(i.release_date || "") <= today; })[0] || null;
    grid.innerHTML = items.map(function (item) {
      var downloadUrl = safeHttps(item.download_url);
      var previewUrl = safeHttps(item.preview_url) || downloadUrl;
      /* live rule: every release_date <= today is downloadable;
         isLatest is styling only */
      var released = String(item.release_date || "") <= today;
      var artist = clean(item.artist) || "Perivelle Studio";
      return '<article class="single panel' + (item === latest ? " is-latest" : "") + '">' +
        '<button class="hole" type="button" data-play-btn data-src="' + esc(previewUrl) + '" data-title="' + esc(item.title || "Freebie") +
        '" data-artist="' + esc(artist) + '" aria-label="Play ' + esc(item.title || "freebie") + '">▶</button>' +
        "<b>" + esc(item.title || "Untitled") + "</b>" +
        "<span>" + esc(categories[item.category]) + " · " +
        esc(released ? "AVAILABLE NOW · " + formatDate(item.release_date) : "COMING " + formatDate(item.release_date)) +
        "<br>By " + esc(artist) + "</span>" +
        '<div class="swave" aria-hidden="true"></div>' +
        '<div class="single-actions"><a href="' + esc(previewUrl) + '" target="_blank" rel="noopener noreferrer">Open MP3 ↗</a>' +
        (released
          ? '<a href="' + esc(downloadUrl) + '" download>Download MP3 ↓</a>'
          : '<span class="freebie-coming">Available ' + esc(formatDate(item.release_date)) + "</span>") +
        "</div>" +
        (item.usage_note
          ? '<details class="freebie-usage"><summary>Usage notes</summary><p>' + esc(item.usage_note) + "</p></details>"
          : "") +
        "</article>";
    }).join("");
    if (items.length) {
      if (count) count.textContent = String(items.length).padStart(2, "0") + " " + (items.length === 1 ? "TRACK" : "TRACKS");
      if (listHead) listHead.hidden = false;
      empty.hidden = true;
    } else {
      if (count) count.textContent = "";
      if (listHead) listHead.hidden = false;
      empty.hidden = false;
      emptyTitle.textContent = "Your first free drop is waiting.";
      emptyText.textContent = "The first free drop is on its way — check back soon.";
    }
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

  /* ---------- render orchestration ---------- */
  function renderAll() {
    var works = unifiedWorks();
    renderSelected(works);
    applyHashFilters();
    renderCatalog(works);
    decorateServices();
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
  if (window.perivelleSiteSettings) {
    settings = window.perivelleSiteSettings;
    cms = window.perivellePublicCmsData || cms;
    renderAll();
  }
})();
