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
  var ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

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

  /* ---------- hero session strip ---------- */
  function renderStrip(works) {
    var box = $("[data-strip-clips]"); if (!box) return;
    var clips = works.filter(function (w) { return w.featured && w.audio; }).slice(0, 4);
    var meta = $("[data-strip-meta]");
    if (!clips.length && settings && settings.audio_player && arr(settings.audio_player.tracks).length) {
      clips = arr(settings.audio_player.tracks).slice(0, 4).map(function (t) {
        return { title: clean(t.title), catName: "AUDIO PLAYER", duration: "", audio: safeHttps(t.src), cover: safeHttps(t.cover) };
      }).filter(function (t) { return t.title && t.audio; });
      if (meta) meta.textContent = "FROM THE AUDIO PLAYER";
    } else if (meta) meta.textContent = "FEATURED WORKS";
    var note = $("[data-strip-note]");
    if (!clips.length) {
      box.innerHTML = "";
      if (note) note.textContent = "No playable clips yet — new sounds are on the way. Check back soon.";
      if (meta) meta.textContent = "COMING SOON";
      return;
    }
    if (note) note.textContent = "The cover says the name, the strip proves the sound. Press a clip: it drives the player bar below.";
    box.innerHTML = clips.map(function (w, i) {
      return '<button class="clip c' + (i + 1) + '" type="button" data-play-btn data-src="' + esc(w.audio) +
        '" data-title="' + esc(w.title) + '" data-cover="' + esc(w.cover) + '">' + esc(w.title) +
        "<small>" + esc(w.catName) + (w.duration ? " · " + esc(w.duration) : "") + "</small></button>";
    }).join("");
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
  function videoEmbed(work) {
    var src = embedUrl(work.video);
    if (!src) return "";
    return '<div class="video-frame"><iframe src="' + esc(src) + '" title="Video preview of ' + esc(work.title) +
      '" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
      ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>';
  }
  /* ---------- Works catalog + filters + featured portfolio ---------- */
  function workRow(w) {
    var meta = ["CATEGORY — " + w.catName.toUpperCase()];
    if (w.duration) meta.push("DURATION — " + w.duration);
    if (creditLine(w)) meta.push("CREDITS — " + creditLine(w));
    meta.push("FORMAT — WAV + MP3");
    var video = "";
    if (w.video) {
      video = /\.(mp4|webm)(\?|$)/i.test(w.video)
        ? '<video controls preload="none" src="' + esc(w.video) + '"' + (w.cover ? ' poster="' + esc(w.cover) + '"' : "") + ' aria-label="Video preview of ' + esc(w.title) + '"></video>'
        : (videoEmbed(w) ||
          '<p><a href="' + esc(w.video) + '" target="_blank" rel="noopener noreferrer" style="color:var(--pink);font-weight:700">Watch the video ↗</a></p>');
    }
    /* play and expand are sibling real buttons (keyboard accessible) */
    return '<div class="witem"><div class="wrow">' +
      (w.audio ? playBtn(w) : '<span class="pbtn" aria-hidden="true" style="opacity:.35">▶</span>') +
      '<button class="wexpand" type="button" data-expand aria-expanded="false" aria-label="Show details for ' + esc(w.title) + '">' +
      '<span class="wt"><b>' + esc(w.title) + "</b><span>" + esc(w.desc || w.catName) + "</span></span>" +
      '<span class="tag">' + esc(w.catName.toUpperCase()) + "</span>" +
      (w.featured ? '<span class="tag feat">★ FEATURED</span>' : "") +
      '<span class="dur">' + esc(w.duration || "—") + '</span><span class="chev" aria-hidden="true">›</span></button></div>' +
      '<div class="wdetail">' + (w.desc ? esc(w.desc) : "") + video +
      '<div class="meta">' + meta.map(esc).join("<br>") + "</div>" +
      '<a class="btn" href="#commission-request" data-drawer-open>Commission something like this ↗</a></div></div>';
  }
  function renderFilters(cats, prods) {
    var svcBox = $("#portfolioServiceFilters .portfolio-filter-links");
    var artBox = $("#portfolioArtistFilters .portfolio-filter-links");
    if (svcBox) {
      svcBox.innerHTML = '<span class="filter-label">SERVICE</span>' +
        '<button class="chip' + (!filters.service ? " on" : "") + '" type="button" data-filter-service="">All works</button>' +
        cats.map(function (c) {
          return '<button class="chip' + (filters.service === String(c.id) ? " on" : "") + '" type="button" data-filter-service="' + esc(c.id) + '">' + esc(c.name) + "</button>";
        }).join("");
    }
    if (artBox) {
      artBox.innerHTML = '<span class="filter-label">PRODUCER</span>' +
        '<button class="chip' + (!filters.creator ? " on" : "") + '" type="button" data-filter-creator="">Everyone</button>' +
        prods.map(function (p) {
          return '<button class="chip' + (filters.creator === String(p.id) ? " on" : "") + '" type="button" data-filter-creator="' + esc(p.id) + '">' + esc(p.name) + "</button>";
        }).join("");
    }
  }
  function renderCatalog(works) {
    var box = $("[data-catalog]"); if (!box) return;
    var cats = categories(), prods = producers();
    renderFilters(cats, prods);
    /* featured portfolio block (live function) */
    var featSection = $("#featuredPortfolio"), featGrid = $("#featuredPortfolioGrid");
    var featured = works.filter(function (w) { return w.featured; });
    if (featSection && featGrid) {
      featSection.hidden = !featured.length;
      featGrid.innerHTML = featured.map(function (w, i) {
        return '<article class="featured-card panel"><div class="film g' + (i % 3 + 1) + '">' +
          (w.cover ? '<img src="' + esc(w.cover) + '" alt="" loading="lazy">' : "") +
          "<span>" + esc(w.title) + '</span></div><div class="fb"><span class="cat" style="font-family:var(--mono);font-size:10px;letter-spacing:.18em;color:var(--pink)">' +
          esc(w.catName.toUpperCase()) + ' <span class="feat">★ FEATURED</span></span><b>' + esc(w.title) + "</b>" +
          (w.desc ? "<p>" + esc(w.desc) + "</p>" : "") + videoEmbed(w) +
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
    var html = "";
    cats.forEach(function (cat, i) {
      if (filters.service && String(cat.id) !== filters.service) return;
      var inCat = visible.filter(function (w) { return String(w.catId) === String(cat.id); });
      var note = CHAPTER_NOTES[cat.name.toLowerCase()] || "";
      html += '<p class="chapter"><span>' + (ROMAN[i] || i + 1) + "</span>" + esc(cat.name) +
        (note ? "<small>" + esc(note) + "</small>" : "") + "</p>";
      html += inCat.length ? inCat.map(workRow).join("")
        : '<p class="wempty">No showcase work in this chapter yet' +
          (cat.name.toLowerCase() === "sound alerts" ? " — the free alerts on the freebies shelf are the place to hear one" : "") +
          ". New works land here as they are released.</p>";
    });
    /* works whose category is not in the category list still show */
    var known = {}; cats.forEach(function (c) { known[String(c.id)] = true; });
    var orphans = visible.filter(function (w) { return !known[String(w.catId)]; });
    if (orphans.length && !filters.service) {
      html += '<p class="chapter"><span>✦</span>More Works</p>' + orphans.map(workRow).join("");
    }
    box.innerHTML = html || '<p class="wempty">No works match this filter yet.</p>';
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

  /* ---------- services stack decoration (CMS cards from public-cms.js) ---------- */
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
    var visibleIndex = 0;
    $$(".service-card", grid).forEach(function (card) {
      if (card.hidden) return;
      var i = visibleIndex++;
      var title = clean((card.querySelector("h3") || {}).textContent) || clean(card.dataset.serviceName);
      if (/bundle/i.test(title)) card.classList.add("bundle");
      if (!card.querySelector(".no")) {
        var no = document.createElement("div");
        no.className = "no"; no.setAttribute("aria-hidden", "true");
        no.textContent = /bundle/i.test(title) ? "★" : String(i + 1).padStart(2, "0");
        card.insertBefore(no, card.firstChild);
      }
      /* deliverables line from CMS service/packages */
      var svc = cmsServices.filter(function (s) { return clean(s.name) === title; })[0];
      if (svc && !card.querySelector(".deliv")) {
        var items = arr(svc.deliverables).map(function (d) {
          return typeof d === "string" ? d : clean(d && (d.label || d.name || d.title));
        }).filter(Boolean);
        if (!items.length) {
          items = packages.filter(function (p) { return p.service_id === svc.service_id; })
            .map(function (p) { return clean(p.name); }).filter(Boolean);
        }
        if (items.length) {
          var deliv = document.createElement("p");
          deliv.className = "deliv";
          deliv.innerHTML = "<b>DELIVERABLES</b> — " + esc(items.join(" · "));
          var price = card.querySelector(".starting");
          if (price) card.insertBefore(deliv, price); else card.appendChild(deliv);
        }
      }
      /* price fallback from service_prices when CMS services absent */
      if (!cmsServices.length && prices.length) {
        var match = prices.filter(function (p) { return clean(p.name).toLowerCase() === title.toLowerCase(); })[0];
        var priceNode = card.querySelector(".starting");
        if (match && match.price && priceNode) priceNode.textContent = "STARTING AT · " + match.price;
      }
      /* actions: Explore (public-cms dialog) + drawer CTA preselected.
         commission-cms.js replaces #orderType options with CMS services
         (value = service_id), so preselect by id when CMS data exists;
         static fallback cards keep live option names. */
      var explore = card.querySelector(".cms-service-details-button");
      /* static fallback cards already carry a drawer CTA in .cta —
         reuse it instead of adding a second one (API-failure path) */
      var existingCta = card.querySelector("[data-service-cta], .cta a[data-drawer-open]");
      if (existingCta) {
        existingCta.setAttribute("data-service-cta", "");
        if (svc) existingCta.dataset.service = svc.service_id;
      }
      if (!existingCta) {
        var actions = document.createElement("div");
        actions.className = explore ? "scard-actions" : "cta";
        var cta = document.createElement("a");
        cta.href = "#commission-request";
        cta.setAttribute("data-drawer-open", "");
        cta.setAttribute("data-service-cta", "");
        cta.dataset.service = svc ? svc.service_id : orderTypeFor(title);
        cta.textContent = "Start with " + title + " ↗";
        if (explore) { explore.parentNode.insertBefore(actions, explore); actions.appendChild(explore); }
        actions.appendChild(cta);
        if (!explore) {
          var main = card.querySelector(".scard-main") || card;
          main.appendChild(actions);
        }
      }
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
    var strip = $("[data-avatar-strip]");
    if (strip) {
      var list = prods.length ? prods : [{ id: "bybi", name: "bybi" }, { id: "rei", name: "rei" }, { id: "yoz", name: "yoz" }];
      strip.innerHTML = list.map(function (p) {
        return '<button class="pv-team-avatar" type="button" data-avatar-producer="' + esc(p.id) + '">' +
          '<img src="' + esc(safeHttps(p.photo) || "pfp.webp") + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'pfp.webp\'">' +
          "<span>" + esc(p.name) + "</span></button>";
      }).join("");
    }
  }
  document.addEventListener("click", function (e) {
    var av = e.target.closest && e.target.closest("[data-avatar-producer]");
    if (av) { location.hash = "#team"; return; } /* router: #team -> Studio view, producers anchor */
    var card = e.target.closest && e.target.closest(".team-card[data-producer-id]");
    if (card && e.type === "keydown") return;
  });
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

  /* ---------- status mirrors, studio links, TOS ---------- */
  function applyMirrors() {
    if (!settings) return;
    var st = settings.commission_status || {};
    var line = [st.status, st.batch, st.slots].map(clean).filter(Boolean).join(" · ");
    if (line) {
      $$("[data-studio-status],[data-commission-status]").forEach(function (el) { el.textContent = line; });
    }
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
    renderStrip(works);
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
  /* static-first paint: avatar strip + honest strip note before CMS arrives */
  renderTeam();
  if (window.perivelleSiteSettings) {
    settings = window.perivelleSiteSettings;
    cms = window.perivellePublicCmsData || cms;
    renderAll();
  }
})();
