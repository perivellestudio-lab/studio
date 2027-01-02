/* Perivelle Alt 4 shell, tabbed views + live feature wiring.
   Data layer reused as-is: /api/site-config, /api/public-cms?resource=all,
   POST /api/commission, GET /api/track-commission, public-cms.js,
   commission-cms.js, producer-profile.js, site-enhancements.js.
   Live ids/hooks preserved so those files keep working unmodified. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.from((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var safeHttps = function (v) { try { var u = new URL(String(v || "")); return u.protocol === "https:" ? u.href : ""; } catch (e) { return ""; } };
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.DISCORD_URL = "https://discord.com/app";
  /* Stage 2B-3: published Website Content text lookup for dynamic
     templates. Values arrive with site-config; before that (or on
     API failure) every caller keeps its exact static fallback.
     {placeholder} values are supplied by code, never by admin. */
  window.__pvContentText = window.__pvContentText || {};
  window.PVText = function (key, fallback, vars) {
    var v = window.__pvContentText[key];
    var out = typeof v === "string" && v.trim() ? v : fallback;
    if (vars) out = String(out).replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, function (match, name) {
      return Object.prototype.hasOwnProperty.call(vars, name)
        ? String(vars[name] == null ? "" : vars[name]) : match;
    });
    return out;
  };

  /* ---------- theme (live key pv_theme) ---------- */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $$("[data-theme-btn]").forEach(function (b) {
      var label = theme === "dark" ? window.PVText("system_theme_to_light", "Switch to light mode") : window.PVText("system_theme_to_dark", "Switch to dark mode");
      b.setAttribute("aria-pressed", String(theme === "dark"));
      b.setAttribute("aria-label", label);
      b.title = label;
      /* icon is inline SVG sun/moon, state driven by html[data-theme] CSS */
    });
  }
  applyTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  /* View Transitions crossfade (owner picked prototype mode C
     2026-12-26 over the veil: smoother on his screen). Primary path
     document.startViewTransition, root snapshot crossfade 380ms
     (CSS ::view-transition-*(root)); toggle/rings are named
     snapshots shown unanimated so they do not ghost, player/drawer
     ride the root crossfade — all snapshots for those 380ms, fox
     morph included, and clicks are swallowed by the overlay until it
     ends. Fallback without startViewTransition: full veil B, ONE
     opaque overlay in the old theme's --bg (z90) fading 1 -> 0 in
     380ms with the theme swapped instantly underneath; rings stay
     live above it, an open drawer/contact pop (above z90) swaps
     instantly without tint. No clone either way, so player/drawer/
     canvas/scroll state is never duplicated. Reduced-motion:
     instant swap, no transition, no rings. */
  var themeFx = null, themeFxTimer = null, themeVeil = null, themeVeilTimer = null;
  var themeVt = null, themePending = null;
  function clearThemeFx() {
    if (themeFxTimer) { clearTimeout(themeFxTimer); themeFxTimer = null; }
    if (themeFx) { themeFx.remove(); themeFx = null; }
    if (themeVeilTimer) { clearTimeout(themeVeilTimer); themeVeilTimer = null; }
    if (themeVeil) {
      if (themeVeil.getAnimations) themeVeil.getAnimations().forEach(function (a) { a.cancel(); });
      themeVeil.remove(); themeVeil = null;
    }
    if (themeVt) {
      /* rapid toggle: skip the running crossfade; its update
         callback still commits, themePending already holds the
         newest target so the final theme stays correct */
      try { themeVt.skipTransition(); } catch (e) {}
      themeVt = null;
    }
  }
  function eclipseRings(origin, named) {
    var r = origin.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var maxR = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
    var fx = document.createElement("div");
    fx.className = "theme-eclipse-fx" + (named ? " pv-rings-named" : "");
    fx.setAttribute("aria-hidden", "true");
    var NS = "http://www.w3.org/2000/svg";
    [0, 140].forEach(function (delay, i) {
      var ring = document.createElementNS(NS, "svg");
      ring.setAttribute("class", "theme-eclipse-ring");
      var c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", cx); c.setAttribute("cy", cy); c.setAttribute("r", "22");
      c.setAttribute("fill", "none");
      c.setAttribute("stroke", i ? "rgba(216,167,200,.85)" : "#b76ba3");
      c.setAttribute("stroke-width", "2");
      c.setAttribute("vector-effect", "non-scaling-stroke");
      c.style.transformOrigin = cx + "px " + cy + "px";
      ring.appendChild(c); fx.appendChild(ring);
      if (c.animate) c.animate(
        [{ transform: "scale(.6)", opacity: .9 },
         { transform: "scale(" + (maxR / 22 * (i ? 0.72 : 1)) + ")", opacity: 0 }],
        { duration: 900, easing: "cubic-bezier(.22,.61,.21,1)", delay: delay, fill: "forwards" });
    });
    document.body.appendChild(fx);
    themeFx = fx;
    var pulse = origin.querySelector(".tt-pulse");
    if (pulse && pulse.animate) pulse.animate(
      [{ transform: "scale(1)", opacity: .9 }, { transform: "scale(1.9)", opacity: 0 }],
      { duration: 620, easing: "ease-out" });
    /* rings end at 900+140ms; keep the overlay until then, then
       leave no residue (veil has its own cleanup) */
    themeFxTimer = setTimeout(function () {
      themeFxTimer = null;
      if (themeFx) { themeFx.remove(); themeFx = null; }
    }, 1080);
  }
  function setTheme(next, origin) {
      var current = themePending || document.documentElement.dataset.theme;
      if (next === current) return;
      var commit = function () {
        applyTheme(next);
        try { localStorage.setItem("pv_theme", next); } catch (e) {}
      };
      var reduceNow = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      /* rapid toggle: previous transition/veil/rings always cleaned
         first, never stacks, no leaked nodes or timers */
      clearThemeFx();
      themePending = next;
      if (reduceNow) { themePending = null; commit(); return; }
      if (document.startViewTransition) {
        /* rings first, named, so they ride the transition as their
           own snapshot instead of ghosting in the root crossfade */
        eclipseRings(origin, true);
        var vt = null;
        try { vt = document.startViewTransition(commit); } catch (e) { vt = null; }
        if (vt) {
          themeVt = vt;
          var settle = function () {
            if (themeVt === vt) themeVt = null;
            if (themePending === next) themePending = null;
          };
          /* skipTransition (rapid toggle) rejects ready/finished;
             swallow every rejection so the console stays clean */
          if (vt.ready) vt.ready.then(function () {}, function () {});
          if (vt.updateCallbackDone) vt.updateCallbackDone.then(function () {}, function () {});
          vt.finished.then(settle, settle);
          return;
        }
        /* startViewTransition threw before committing: drop the
           named rings and fall through to the veil fallback */
        clearThemeFx();
        themePending = next;
      }
      /* fallback veil B in the OLD theme's --bg (read before the
         swap), fully opaque so frame one shows no step into the
         new theme; only veil opacity animates */
      var oldBg = "";
      try { oldBg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(); } catch (e) {}
      if (!oldBg) oldBg = next === "light" ? "#120b1a" : "#f4e8ff";
      var veil = document.createElement("div");
      veil.className = "theme-veil";
      veil.setAttribute("aria-hidden", "true");
      veil.style.background = oldBg;
      veil.style.opacity = "1";
      document.body.appendChild(veil);
      themeVeil = veil;
      commit();
      themePending = null;
      var dropVeil = function () {
        if (themeVeil === veil) { veil.remove(); themeVeil = null; }
      };
      if (veil.animate) {
        var anim = veil.animate([{ opacity: 1 }, { opacity: 0 }],
          { duration: 380, easing: "cubic-bezier(.22,.61,.36,1)", fill: "forwards" });
        anim.onfinish = dropVeil;
      }
      /* safety cleanup if WAAPI is missing or onfinish never fires */
      themeVeilTimer = setTimeout(function () { themeVeilTimer = null; dropVeil(); }, 500);
      eclipseRings(origin, false);
  }
  $$("[data-theme-btn]").forEach(function (b) {
    b.addEventListener("click", function () {
      var current = themePending || document.documentElement.dataset.theme;
      setTheme(current === "dark" ? "light" : "dark", b);
    });
  });

  /* ---------- topbar / burger / contact ---------- */
  var topbar = $(".topbar"), burger = $("[data-burger]"), mmenu = $("[data-mmenu]");
  var topbarScrolled = false;
  addEventListener("scroll", function () {
    var s = scrollY > 2;
    if (s !== topbarScrolled) { topbarScrolled = s; topbar.classList.toggle("scrolled", s); }
  }, { passive: true });
  function closeMenu() {
    mmenu.classList.remove("open");
    burger.setAttribute("aria-expanded", "false");
    var more = mmenu.querySelector("details");
    if (more) more.open = false;
  }
  burger.addEventListener("click", function () {
    if (mmenu.classList.contains("open")) { closeMenu(); return; }
    var open = mmenu.classList.toggle("open");
    burger.setAttribute("aria-expanded", String(open));
  });
  mmenu.querySelectorAll("a").forEach(function (a) { a.addEventListener("click", closeMenu); });

  var cpop = $("#contactMenu"), ctrigger = $("#contactTrigger");
  function closeContact() { cpop.hidden = true; ctrigger.setAttribute("aria-expanded", "false"); }
  function openContact() {
    cpop.hidden = false; ctrigger.setAttribute("aria-expanded", "true"); closeMenu();
  }
  $$("[data-contact-btn]").forEach(function (b) {
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      if (cpop.hidden) openContact(); else closeContact();
    });
  });
  document.addEventListener("click", function (e) {
    if (!cpop.hidden && !e.target.closest("#contactMenu") && !e.target.closest("[data-contact-btn]")) closeContact();
  });
  /* live contact population: CMS studio_links, https/email only */
  function setContactLink(id, url, kind) {
    var link = document.getElementById(id); if (!link) return;
    var target = "";
    if (kind === "email") {
      var email = String(url || "").trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) target = "mailto:" + email;
    } else {
      var value = String(url || "").trim();
      if (/^https:\/\//i.test(value)) target = value;
    }
    if (target) { link.href = target; link.hidden = false; }
    else { link.removeAttribute("href"); link.hidden = true; }
  }
  function applyContactLinks(links) {
    links = links || {};
    setContactLink("contactDiscord", links.discord);
    setContactLink("contactTwitter", links.twitter);
    setContactLink("footDiscord", links.discord);
    setContactLink("footTwitter", links.twitter);
    setContactLink("contactVgen", links.vgen);
    setContactLink("contactEmail", links.email, "email");
    var pop = document.getElementById("contactMenu");
    if (pop) {
      pop.querySelectorAll("[data-custom-contact]").forEach(function (el) { el.remove(); });
      var note = pop.querySelector("[data-contact-empty]");
      (Array.isArray(links.custom_links) ? links.custom_links : []).slice(0, 12).forEach(function (item) {
        var label = item && typeof item.label === "string" ? item.label.trim().slice(0, 40) : "";
        var url = item && typeof item.url === "string" ? item.url.trim() : "";
        if (!label || !/^https:\/\//i.test(url) || url.length > 1000) return;
        var a = document.createElement("a");
        a.className = "contact-option"; a.setAttribute("data-custom-contact", "");
        a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
        var ic = document.createElement("span"); ic.className = "ic"; ic.setAttribute("aria-hidden", "true"); ic.textContent = "✦";
        var text = document.createElement("span"); text.textContent = label;
        a.appendChild(ic); a.appendChild(text);
        pop.insertBefore(a, note);
      });
    }
    var any = ["contactDiscord", "contactTwitter", "contactVgen", "contactEmail"].some(function (i) {
      var el = document.getElementById(i); return el && !el.hidden;
    }) || !!(pop && pop.querySelector("[data-custom-contact]"));
    var empty = $("[data-contact-empty]"); if (empty) empty.hidden = any;
  }
  window.addEventListener("perivelle:contact-ready", function (e) { applyContactLinks(e.detail || {}); });
  window.addEventListener("perivelle:contact-links", function (e) { applyContactLinks(e.detail || {}); });

  /* ---------- commission drawer ---------- */
  var drawer = $("[data-drawer]"), backdrop = $("[data-drawer-backdrop]"), lastFocus = null;
  function openDrawer(service) {
    lastFocus = document.activeElement;
    drawer.classList.add("open"); backdrop.classList.add("open");
    drawer.removeAttribute("inert");
    document.body.style.overflow = "hidden";
    closeContact(); closeMenu();
    if (service) preselectService(service);
    var c = $("[data-drawer-close]"); if (c) c.focus();
  }
  function closeDrawer() {
    if (!drawer.classList.contains("open")) return;
    drawer.classList.remove("open"); backdrop.classList.remove("open");
    drawer.setAttribute("inert", "");
    document.body.style.overflow = "";
    if (location.hash === "#commission-request") history.replaceState(null, "", "#commission");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function preselectService(service) {
    var select = $("#orderType"); if (!select) return;
    var wanted = String(service).toLowerCase();
    var match = Array.from(select.options).find(function (o) {
      return o.value === service || o.textContent.trim().toLowerCase() === wanted;
    });
    if (match) { select.value = match.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
  }
  window.perivelleOpenCommission = openDrawer;
  document.addEventListener("click", function (e) {
    var opener = e.target.closest && e.target.closest("[data-drawer-open]");
    if (opener) { e.preventDefault(); openDrawer(opener.dataset.service || ""); return; }
    var req = e.target.closest && e.target.closest("a.service-request");
    if (req) { e.preventDefault(); openDrawer(req.dataset.service || ""); }
  });
  $("[data-drawer-close]").addEventListener("click", closeDrawer);
  backdrop.addEventListener("click", closeDrawer);
  /* focus trap: aria-modal drawer keeps Tab/Shift+Tab inside while open */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Tab" || !drawer.classList.contains("open")) return;
    var focusable = $$("a[href],button:not([disabled]),input:not([disabled]):not([type='hidden']),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])", drawer)
      .filter(function (el) { return el.getClientRects().length > 0; });
    if (!focusable.length) { e.preventDefault(); return; }
    var first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !drawer.contains(document.activeElement))) {
      e.preventDefault(); first.focus();
    }
  });

  /* ---------- tab router (live hash compatibility) ---------- */
  var ROUTES = {
    "": ["home", null], home: ["home", null], catalog: ["home", null],
    selected: ["home", "selected"],
    works: ["portfolio", "works"], portfolio: ["portfolio", "works"],
    services: ["services", "services"], workflow: ["services", "workflow"], credits: ["services", "credits"],
    studio: ["studio", "studio"], team: ["studio", "team"],
    commission: ["commission", "commission"], custom: ["commission", "commission"],
    track: ["track", "track"], freebies: ["freebies", "freebies"],
    faq: ["faq", "faq"], terms: ["terms", "terms"], tos: ["terms", "terms"], privacy: ["privacy", "privacy"], license: ["license", "license"]
  };
  var TITLES = {
    home: "Perivelle Studio: Sound that brings your world to life",
    portfolio: "Works | Perivelle", services: "Services | Perivelle",
    studio: "Studio | Perivelle", commission: "Commission | Perivelle",
    track: "Track Commission | Perivelle", freebies: "Free Audio Downloads | Perivelle",
    faq: "FAQ | Perivelle", terms: "Terms of Service | Perivelle", privacy: "Privacy | Perivelle", license: "Licensing | Perivelle"
  };
  var NAV_FOR_VIEW = { home: "home", portfolio: "portfolio", services: "services", studio: "studio", faq: "faq", track: "track" }; /* commission/freebies/license: no primary highlight */
  var currentView = null;
  function parseHash() {
    var raw = (location.hash || "").slice(1);
    var q = raw.indexOf("?");
    return { key: (q >= 0 ? raw.slice(0, q) : raw).split("/")[0].toLowerCase(), query: q >= 0 ? raw.slice(q + 1) : "" };
  }
  function renderView(scroll) {
    var parsed = parseHash();
    if (parsed.key === "commission-request") {
      showView("commission", "commission", false);
      openDrawer("");
      return;
    }
    var route = ROUTES[parsed.key] || ROUTES[""];
    showView(route[0], route[1], scroll);
    if (route[0] === "portfolio" && window.perivelleApplyProducerFilter) window.perivelleApplyProducerFilter();
  }
  /* Stage1 nav chip FLIP: decorative chip glides to active tab.
     First placement + reduced-motion + hidden nav (burger widths)
     snap instantly; rapid switching cancels and re-measures the
     chip's current visual rect so it never strands. */
  var navEl = $(".topbar nav"), navChip = $(".nav-chip"), chipAnim = null, chipPlaced = false;
  function placeChip(animate) {
    if (!navEl || !navChip) return;
    var on = navEl.querySelector("a.on");
    if (!on || navEl.offsetParent === null || !on.offsetWidth) {
      navChip.style.opacity = "0"; navEl.classList.remove("chip-on"); chipPlaced = false; return;
    }
    var navR = navEl.getBoundingClientRect(), r = on.getBoundingClientRect();
    var x = r.left - navR.left, y = r.top - navR.top;
    var prev = chipPlaced ? navChip.getBoundingClientRect() : null;
    if (chipAnim) { chipAnim.cancel(); chipAnim = null; }
    navChip.style.width = r.width + "px"; navChip.style.height = r.height + "px";
    navChip.style.transform = "translate(" + x + "px," + y + "px)";
    navChip.style.opacity = "1"; navEl.classList.add("chip-on");
    if (animate && prev && !reduced && navChip.animate) {
      var dx = (prev.left - navR.left) - x, sx = prev.width / r.width;
      if (Math.abs(dx) > 1 || Math.abs(sx - 1) > .01) {
        chipAnim = navChip.animate([
          { transform: "translate(" + (x + dx) + "px," + y + "px) scaleX(" + sx + ")" },
          { transform: "translate(" + x + "px," + y + "px) scaleX(1)" }
        ], { duration: 450, easing: "cubic-bezier(.16,1,.3,1)" });
        chipAnim.onfinish = chipAnim.oncancel = function () { chipAnim = null; };
      }
    }
    chipPlaced = true;
  }
  var chipResizeT = null;
  window.addEventListener("resize", function () {
    clearTimeout(chipResizeT);
    chipResizeT = setTimeout(function () { placeChip(false); }, 120);
  });
  /* Stage1 footer signature: draw once on first reveal; back-to-top
     tug button uses Lenis when running, native otherwise. */
  var footEl = $("footer");
  if (footEl && "IntersectionObserver" in window && !reduced) {
    var sigIO = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (en.isIntersecting) { footEl.classList.add("sig-drawn"); sigIO.disconnect(); }
      });
    }, { threshold: .35 });
    sigIO.observe(footEl);
  } else if (footEl) footEl.classList.add("sig-drawn");
  /* Footer tidy: hide Freebies edge tab while footer is visible so it
     never covers the EXPLORE heading (owner HP screenshot), mirroring
     the player's footer auto-hide. */
  if (footEl && "IntersectionObserver" in window) {
    new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        document.documentElement.classList.toggle("footer-visible", en.isIntersecting);
      });
    }, { rootMargin: "180px 0px 0px 0px" }).observe(footEl);
  }
  var toTop = $("[data-to-top]");
  if (toTop) toTop.addEventListener("click", function () {
    var lenis = window.__perivelleLenis;
    if (lenis && !reduced) lenis.scrollTo(0, { duration: .9 });
    else window.scrollTo({ top: 0, left: 0, behavior: reduced ? "auto" : "smooth" });
  });

  function showView(view, anchorId, scroll) {
    var changed = view !== currentView && currentView !== null;
    currentView = view;
    $$("main > .page-view").forEach(function (v) {
      v.hidden = v.dataset.page !== view;
      if (!v.hidden && changed && !reduced) {
        v.classList.remove("view-enter");
        void v.offsetWidth; /* restart wipe on rapid tab switches */
        v.classList.add("view-enter");
        v.addEventListener("animationend", function h() {
          v.classList.remove("view-enter"); v.removeEventListener("animationend", h);
        });
      }
    });
    document.documentElement.dataset.activeView = view;
    document.title = view === "home" ? window.PVText("seo_title", TITLES.home) : window.PVText("seo_title_" + (view === "portfolio" ? "works" : view), TITLES[view] || TITLES.home);
    var navKey = NAV_FOR_VIEW[view] || null;
    $$(".topbar nav a, .mmenu a").forEach(function (a) {
      var on = a.dataset.pageLink === navKey;
      a.classList.toggle("on", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    placeChip(currentView !== null);
    if (scroll === false) return;
    /* Programmatic scrolls go through Lenis when it is running (native
       smooth-scroll would fight its per-frame steps, the patah-patah
       bug); native smooth remains the no-Lenis fallback. */
    var lenis = window.__perivelleLenis;
    var topAnchors = { home: 1, works: 1, services: 1, studio: 1, commission: 1, track: 1, freebies: 1, faq: 1, terms: 1, privacy: 1, license: 1 };
    if (anchorId && !topAnchors[anchorId]) {
      var el = document.getElementById(anchorId);
      if (el && !el.hidden) {
        if (lenis && !reduced) lenis.scrollTo(el, { offset: -76, duration: 1.0 });
        else el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
        return;
      }
    }
    /* Explicit navigation always lands at the top (incl. Home clicked
       while already on Home, whose route anchor is null). */
    if (lenis && !reduced) lenis.scrollTo(0, { duration: 0.9 });
    else window.scrollTo({ top: 0, left: 0, behavior: reduced ? "auto" : "smooth" });
  }
  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest('a[href^="#"]');
    if (!link || link.hasAttribute("data-open-contact") || link.hasAttribute("data-drawer-open")) return;
    var raw = link.getAttribute("href").slice(1);
    var key = raw.split("?")[0].split("/")[0].toLowerCase();
    if (!(key in ROUTES) && key !== "commission-request") return;
    e.preventDefault();
    if (location.hash !== "#" + raw) history.pushState(null, "", "#" + raw);
    renderView(true);
  });
  window.addEventListener("popstate", function () { renderView(true); });
  window.addEventListener("hashchange", function () { renderView(true); });

  /* No cross-view scrollspy: primary nav state comes from the active
     view alone, so every label predicts its destination. */

  /* headline line-rise: wrap each h2 segment (text / <em>) in a
     mask so it rises once when its section reveals. Segments only,
     never per-letter; no-JS and reduced-motion keep plain text. */
  if (!reduced) {
    $$(".sec h2").forEach(function (h) {
      var nodes = Array.from(h.childNodes).filter(function (n) {
        return n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim());
      });
      if (nodes.length < 1 || nodes.length > 3) return;
      nodes.forEach(function (n, i) {
        var mask = document.createElement("span"); mask.className = "hl-mask";
        if (n.nodeType === 3 && /\s$/.test(n.textContent)) mask.style.marginRight = ".22em";
        var inner = document.createElement("span"); inner.className = "hl-in";
        inner.style.setProperty("--i", i);
        h.insertBefore(mask, n); inner.appendChild(n); mask.appendChild(inner);
      });
    });
  }

  /* reveal */
  if ("IntersectionObserver" in window && !reduced) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.08 });
    $$(".rv,.rvh").forEach(function (el) { io.observe(el); });
  } else {
    $$(".rv,.rvh").forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- player (live dock behaviour, Alt 4 bar) ---------- */
  var dock = $("#pvAudioDock"), audio = $("#pvAudioElement");
  /* never download the queue-head MP3 on page load: src is set
     for title/cover, bytes load only on play (preload=none) */
  audio.preload = "none";
  var pTitle = $("#pvAudioTitle"), pArtist = $("#pvAudioArtist"), pCover = $("#pvAudioCover");
  var pCoverWrap = $("#pvAudioCoverWrap"), pFox = $("#pvAudioFox"), pAvatar = $("#pvAudioAvatar");
  var pPlay = $("#pvAudioPlay"), pPrev = $("#pvAudioPrevious"), pNext = $("#pvAudioNext");
  var pSeek = $("#pvAudioSeek"), pTime = $("#pvAudioTime"), pEmpty = $("#pvAudioEmpty");
  /* Bottom player = shuffled playlist of every BGM uploaded in the
     admin dashboard (owner 2026-12-21, BGM + Freebies only): Works
     category BGM with an audio_url + every Freebie with audio,
     collected by
     alt4-sections.js and handed over via perivelleSetBgmPlaylist.
     The old studio_settings audio_player track list is no longer the
     source (only its enabled flag is still honoured). Queue is a
     Fisher-Yates shuffle of the pool; next/prev walk the queue with
     a play history, reshuffling at the end without repeating the
     track that just played (pool > 1). Ad-hoc tracks clicked in
     Works (any category, owner 2026-12-21 16:29 WIB: no Works
     now-playing bar, this floating player is the only player),
     Selected Works / Freebies join the same player (pool:false,
     never enter the pool) and take over; next/prev/ended then
     continue into the shuffled BGM queue (prev walks play history
     first). A pool refresh never interrupts an ad-hoc track.
     Exception (owner 2026-12-21 16:35 WIB): a Sound Alerts work
     played ad-hoc stops on ended instead of auto-advancing into
     the shuffled pool — a short alert must not surprise-start a
     random song; it stays loaded, replayable, and next/prev are
     manual user actions into history/queue. Pool tracks (incl.
     Freebies alerts) still advance normally. */
  var tracks = [], current = -1, queue = [], qpos = -1;
  var playHistory = [], hpos = -1, poolSignature = null, autoCloseTimer = 0;
  var playIntent = false; /* current track is meant to be sounding (CORS-retry resume) */
  var corsRetriedSrc = ""; /* src already retried without CORS (once per track, reset on src change) */
  var pendingSeekSeconds = null; /* pool-identity refresh: restore position in the new file */
  var volumeLevel = 0.72, isMuted = false;
  try {
    var savedVol = JSON.parse(localStorage.getItem("pv_audio_volume") || "null");
    if (savedVol && Number.isFinite(savedVol.volume)) volumeLevel = Math.max(0, Math.min(1, savedVol.volume));
    if (savedVol && typeof savedVol.muted === "boolean") isMuted = savedVol.muted;
  } catch (e) {}
  var volSlider = $("#pvAudioVolume"), volToggle = $("#pvAudioVolumeToggle"), volValue = $("#pvAudioVolumeValue");
  function currentTrack() { return tracks[current] || null; }
  function fmtTime(s) {
    if (!Number.isFinite(s) || s < 0) s = 0;
    return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  }
  /* floating player cover (owner 2026-12-21 14:39 WIB, batch with
     Works placeholder C): real cover wins unchanged; no cover or a
     broken cover image shows the fox-line + stardust placeholder
     seeded per track, never a broken icon. Display only — pool
     membership, shuffle, and playback logic are untouched. Only
     seeded numbers enter the SVG; title/artist go through
     textContent, so CMS escaping is unaffected. */
  var brokenDockCovers = {};
  function dockFoxSvg(seedKey) {
    var h = 0, str = String(seedKey || "perivelle");
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    var seed = (h * 997 + 13) >>> 0;
    var rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    var stars = "";
    for (var j = 0; j < 7; j++) {
      stars += '<circle cx="' + (8 + rnd() * 84).toFixed(1) + '" cy="' + (8 + rnd() * 40).toFixed(1) +
        '" r="' + (0.9 + rnd() * 1.3).toFixed(1) + '" fill="currentColor" opacity="' +
        (0.35 + rnd() * 0.5).toFixed(2) + '"/>';
    }
    return '<svg class="p-fox-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + stars +
      '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">' +
      '<path d="M26 30 L34 58 L50 76 L66 58 L74 30 L58 42 L42 42 Z"/>' +
      '<path d="M34 58 L50 66 L66 58" opacity=".55"/></g>' +
      '<circle cx="41" cy="54" r="2.4" fill="currentColor"/>' +
      '<circle cx="59" cy="54" r="2.4" fill="currentColor"/>' +
      '<circle cx="50" cy="70" r="2" fill="currentColor" opacity=".8"/></svg>';
  }
  /* owner 2026-12-21 15:03 WIB: a visible cover <img> paints the
     browser broken-image icon while pending/failing, before the
     error handler runs. The dock cover therefore stays hidden +
     opacity 0 until its load succeeds (fox placeholder clean
     underneath); cached complete+naturalWidth settles it without
     waiting for an event that may already have fired. */
  function dockCoverLoaded() {
    pCover.hidden = false;
    pCover.classList.add("is-loaded");
    if (pCoverWrap) pCoverWrap.classList.remove("is-placeholder");
  }
  function dockCoverBroken() {
    var src = pCover.dataset.coverSrc;
    if (src) brokenDockCovers[src] = true; /* session memory: no retry */
    pCover.hidden = true;
    pCover.classList.remove("is-loaded");
    pCover.removeAttribute("src");
    delete pCover.dataset.coverSrc;
    if (pCoverWrap) pCoverWrap.classList.add("is-placeholder");
  }
  function setDockCover(track) {
    if (pFox) pFox.innerHTML = dockFoxSvg(track ? track.title + "|" + track.src : "perivelle");
    var usable = !!(track && track.cover && !brokenDockCovers[track.cover]);
    if (!pCover) return;
    if (!usable) {
      pCover.hidden = true;
      pCover.classList.remove("is-loaded");
      pCover.removeAttribute("src");
      delete pCover.dataset.coverSrc;
      if (pCoverWrap) pCoverWrap.classList.add("is-placeholder");
      return;
    }
    var same = pCover.getAttribute("src") === track.cover;
    pCover.dataset.coverSrc = track.cover;
    if (same && pCover.complete && pCover.naturalWidth > 0) { dockCoverLoaded(); return; }
    /* pending (or new) cover: fox only until load succeeds */
    pCover.hidden = true;
    pCover.classList.remove("is-loaded");
    if (pCoverWrap) pCoverWrap.classList.add("is-placeholder");
    if (!same) pCover.src = track.cover;
    if (pCover.complete) { /* cached: no load/error event will follow */
      if (pCover.naturalWidth > 0) dockCoverLoaded(); else dockCoverBroken();
    }
  }
  function setDockMeta(track) {
    var artist = track && String(track.artist || "").trim() ? String(track.artist).trim() : window.PVText("player_artist_default", "Perivelle Studio");
    var category = track && String(track.category || "").trim() ? String(track.category).trim() : "";
    pArtist.textContent = ribbonUnavailable ? window.PVText("player_waveform_unavailable", "Audio mode · waveform unavailable for this source") : artist + (category ? " \u00b7 " + category : " \u00b7 " + window.PVText("player_original_audio_suffix", "ORIGINAL AUDIO"));
    if (pAvatar) {
      var bare = artist.replace(/\s*\([^)]*\)\s*$/, "");
      pAvatar.textContent = (bare.split(/\s+/).pop() || "p")[0].toLowerCase();
    }
  }
  if (pCover) {
    pCover.addEventListener("load", function () {
      /* ignore a stale load for a cover no longer current */
      if (pCover.getAttribute("src") !== pCover.dataset.coverSrc) return;
      if (pCover.naturalWidth > 0) dockCoverLoaded(); else dockCoverBroken();
    });
    pCover.addEventListener("error", function () {
      if (pCover.getAttribute("src") !== pCover.dataset.coverSrc) return;
      dockCoverBroken();
    });
  }
  function syncPlayer() {
    var t = currentTrack(), playing = !audio.paused && !audio.ended;
    dock.classList.toggle("is-playing", playing);
    /* owner 2026-12-22: icon is inline SVG; toggle its state
       class, never overwrite the button with a text glyph */
    pPlay.classList.toggle("is-playing", playing);
    pPlay.setAttribute("aria-pressed", String(playing));
    pPlay.setAttribute("aria-label", playing ? window.PVText("player_pause_aria", "Pause audio") : window.PVText("player_play_aria", "Play audio"));
    pTime.textContent = fmtTime(audio.currentTime) + " / " + fmtTime(audio.duration);
    if (Number.isFinite(audio.duration) && audio.duration > 0 && document.activeElement !== pSeek) {
      pSeek.value = String((audio.currentTime / audio.duration) * 100);
    }
    $$(".gate .vu").forEach(function (v) { v.classList.toggle("live", playing); });
    if (!t) { pPlay.disabled = true; pPrev.disabled = true; pNext.disabled = true; pSeek.disabled = true; }
    else {
      pPlay.disabled = false;
      /* seek needs metadata, which now loads on first play */
      pSeek.disabled = !(Number.isFinite(audio.duration) && audio.duration > 0);
      var canQueue = queue.length > 1 || (queue.length === 1 && !t.pool);
      pPrev.disabled = !(hpos > 0 || canQueue);
      pNext.disabled = !(hpos < playHistory.length - 1 || canQueue);
    }
  }
  function syncVolume() {
    var gain = currentTrack() && Number.isFinite(currentTrack().normalizationGain) ? currentTrack().normalizationGain : 1;
    audio.volume = Math.min(1, volumeLevel * gain);
    audio.muted = isMuted;
    volSlider.value = String(volumeLevel);
    volValue.textContent = Math.round((isMuted ? 0 : volumeLevel) * 100) + "%";
    var eff = isMuted || volumeLevel === 0;
    volToggle.setAttribute("aria-label", eff ? window.PVText("player_unmute_aria", "Unmute audio") : window.PVText("player_mute_aria", "Mute audio"));
    volToggle.setAttribute("aria-pressed", String(eff));
    /* owner 2026-12-22: speaker/muted SVG pair, class toggle
       only — the old note/cross glyph rendered broken on device */
    volToggle.classList.toggle("is-muted", eff);
  }
  function saveVolume() {
    try { localStorage.setItem("pv_audio_volume", JSON.stringify({ volume: volumeLevel, muted: isMuted })); } catch (e) {}
  }
  /* Stage 3: ONE audio-reactive loop, owned by this player module.
     The existing analyser is the only chain (no second AudioContext /
     MediaElementSource); the CTA ribbon registers as a consumer gated
     by viewport + document visibility. Reduced motion: analyser never
     created, ribbon stays static. */
  var analyser = null, audioCtx = null, rafId = 0, freqData = null;
  var analyserConnected = false; /* MediaElementSource attached: element output now routes
     through WebAudio forever, so a cross-origin source without CORS would
     play SILENT through it — never drop crossorigin once this is true, and
     never attach it while a non-CORS source is loaded (see error handler) */
  var ribbon = $(".cta-ribbon"), ribbonTicks = ribbon ? $$("rect", ribbon) : [];
  var ribbonBase = ribbonTicks.map(function (t) { return parseFloat(t.getAttribute("height")) || 8; });
  var ribbonScale = ribbonTicks.map(function () { return 1; });
  var ribbonInView = false, ribbonLive = false, ribbonUnavailable = false;
  var analyserResumePending = false;
  function setupAnalyser() {
    if (analyser || analyserConnected || reduced) return;
    /* a CORS-fallback source (crossorigin dropped by the error retry)
       must keep playing direct: attaching MediaElementSource now
       would silence it. The next track restores crossorigin in
       loadTrack, and the analyser attaches on that play instead */
    if (audio.crossOrigin !== "anonymous") return;
    var source = null;
    try {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      audioCtx = audioCtx || new Ctor();
      /* attaching to a suspended context (autoplay without a
         gesture yet) would also silence the element: resume first,
         attach only once running, otherwise stay direct */
      if (audioCtx.state !== "running") {
        if (!analyserResumePending) {
          analyserResumePending = true;
          audioCtx.resume().then(function () {
            analyserResumePending = false;
            if (audioCtx && audioCtx.state === "running") setupAnalyser();
          }).catch(function () { analyserResumePending = false; });
        }
        return;
      }
      source = audioCtx.createMediaElementSource(audio);
      analyserConnected = true;
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser); analyser.connect(audioCtx.destination);
      freqData = new Uint8Array(analyser.frequencyBinCount);
    } catch (e) {
      analyser = null; freqData = null;
      /* source created but chain failed: route it straight to the
         destination so playback is never left silent */
      if (source && audioCtx) { try { source.connect(audioCtx.destination); } catch (e2) {} }
    }
  }
  /* every new src (and every explicit retry of a broken file) starts
     CORS-clean again: crossorigin restored, one fresh CORS retry
     allowed for that track, ribbon allowed again. Without this the
     first broken file (Collab 404) poisoned every later track —
     cross-origin media without CORS through the analyser is silent
     while the UI claims playing (CR ronde 1 HIGH) */
  function restoreCors() {
    audio.crossOrigin = "anonymous";
    corsRetriedSrc = "";
    ribbonUnavailable = false;
    resetRibbon();
  }
  function resetRibbon() {
    if (!ribbonLive) return;
    ribbonLive = false;
    ribbon.classList.remove("is-live");
    ribbonTicks.forEach(function (t, i) { t.style.transform = ""; ribbonScale[i] = 1; });
  }
  function drawRibbon(data) {
    if (!ribbon || !data) { resetRibbon(); return; }
    if (!ribbonLive) { ribbonLive = true; ribbon.classList.add("is-live"); }
    var stride = innerWidth <= 820 ? 2 : 1; /* mobile: fewer ticks updated */
    for (var i = 0; i < ribbonTicks.length; i += stride) {
      var bin = Math.floor(1 + Math.pow(i / Math.max(1, ribbonTicks.length - 1), 1.2) * 36);
      var v = ((data[bin] || 0) + (data[bin + 1] || 0) + (data[bin + 2] || 0)) / 765;
      var target = 0.6 + Math.pow(v, 0.6) * 1.0;
      target = Math.max(0.3, Math.min(target, 1.5, 148 / ribbonBase[i]));
      ribbonScale[i] += (target - ribbonScale[i]) * 0.35;
      ribbonTicks[i].style.transform = "scaleY(" + ribbonScale[i].toFixed(3) + ")";
    }
  }
  function loopWanted() {
    if (reduced || audio.paused || audio.ended || document.hidden) return false;
    var canvasVisible = innerWidth > 900 && !dock.classList.contains("is-hidden");
    return ribbonInView || canvasVisible;
  }
  function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
  function startLoop() { if (!rafId && loopWanted()) rafId = requestAnimationFrame(drawBars); }
  function drawBars() {
    rafId = 0;
    var canvas = $("#pvBeatWaveOverlay");
    var data = null;
    if (analyser && !audio.paused && freqData) {
      analyser.getByteFrequencyData(freqData);
      data = freqData;
    }
    if (canvas) {
      var ctx = canvas.getContext("2d");
      var bars = 18, w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < bars; i++) {
        var v = data ? data[Math.floor(i * data.length / bars / 2)] / 255 : 0.12;
        var bh = Math.max(3, v * h);
        ctx.fillStyle = i % 3 === 0 ? "#ff5093" : "#b87bd8";
        ctx.fillRect(i * (w / bars) + 1, h - bh, w / bars - 3, bh);
      }
    }
    /* ribbon consumer: only while CTA in view; otherwise static envelope */
    if (ribbonInView && data && !reduced && !ribbonUnavailable) drawRibbon(data); else resetRibbon();
    if (loopWanted()) rafId = requestAnimationFrame(drawBars);
  }
  if (ribbon && "IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      ribbonInView = entries[0].isIntersecting;
      if (!ribbonInView) resetRibbon();
      startLoop();
    }, { threshold: 0.12 }).observe($(".cta-band") || ribbon);
  } else if (ribbon) { ribbonInView = true; }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { stopLoop(); resetRibbon(); } else startLoop();
  });
  function poolIndices() {
    var out = [];
    tracks.forEach(function (t, i) { if (t.pool) out.push(i); });
    return out;
  }
  /* Fisher-Yates; when avoidFirst is set and the pool has more than
     one track, the first draw is never that track (no immediate
     repeat across a reshuffle). */
  function shuffledQueue(indices, avoidFirst) {
    var out = indices.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    if (out.length > 1 && avoidFirst != null && out[0] === avoidFirst) {
      var k = 1 + Math.floor(Math.random() * (out.length - 1));
      var t2 = out[0]; out[0] = out[k]; out[k] = t2;
    }
    return out;
  }
  function loadTrack(index, autoplay) {
    if (!tracks[index]) return;
    current = index;
    var t = currentTrack();
    pTitle.textContent = t.title;
    setDockMeta(t);
    setDockCover(t);
    /* a single BGM loops; with a real queue, ended advances instead */
    audio.loop = t.pool === true && poolIndices().length === 1;
    playIntent = !!autoplay;
    var sameSrc = audio.getAttribute("src") === t.src;
    var brokenSame = sameSrc && !!audio.error;
    if (!sameSrc) {
      pendingSeekSeconds = null; /* a manual track change cancels a refresh seek */
      restoreCors(); /* new track: crossorigin back, fresh CORS retry */
      audio.src = t.src;
    } else if (brokenSame && autoplay) {
      restoreCors(); /* explicit replay retries a broken file CORS-clean */
      audio.load();
    }
    /* meta refresh under a broken track (autoplay false) keeps the
       honest error state instead of flickering it away and
       re-requesting the dead file on every CMS refresh; the row
       chip / retry click is the recovery path. A same-src valid
       CORS-fallback track keeps its dropped crossorigin untouched —
       restoring it mid-track would let the analyser attach and
       silence a source that is playing direct */
    dock.dataset.error = brokenSame && !autoplay ? "true" : "false";
    if (brokenSame && !autoplay) pArtist.textContent = window.PVText("player_audio_load_error", "Audio could not be loaded");
    syncVolume(); syncPlayer();
    if (autoplay) audio.play().catch(function () {
      pArtist.textContent = audio.error ? window.PVText("player_audio_load_error", "Audio could not be loaded") : window.PVText("player_tap_play", "Tap play to start audio");
      syncPlayer();
    });
  }
  function goTo(index, autoplay) {
    if (index === current) { loadTrack(index, autoplay); return; } /* meta refresh: history untouched */
    if (playHistory[hpos] !== index) {
      playHistory = playHistory.slice(0, hpos + 1);
      playHistory.push(index);
      hpos = playHistory.length - 1;
    }
    loadTrack(index, autoplay);
  }
  function nextTrack(autoplay) {
    if (hpos < playHistory.length - 1) { /* forward through history first */
      hpos++; loadTrack(playHistory[hpos], autoplay); return true;
    }
    var pool = poolIndices();
    if (!pool.length) return false;
    if (pool.length === 1 && currentTrack() && currentTrack().pool) return false; /* sole BGM loops */
    qpos++;
    if (qpos >= queue.length) { queue = shuffledQueue(pool, current); qpos = 0; }
    if (queue[qpos] === current) { /* ad-hoc click landed on the queued track */
      qpos++;
      if (qpos >= queue.length) { queue = shuffledQueue(pool, current); qpos = 0; }
    }
    goTo(queue[qpos], autoplay);
    return true;
  }
  function prevTrack() {
    if (hpos > 0) { hpos--; loadTrack(playHistory[hpos], true); return true; }
    if (queue.length > 1 || (queue.length === 1 && currentTrack() && !currentTrack().pool)) {
      /* start of history: step back in the queue (qpos -1 = ad-hoc
         preserved across a pool refresh, prev lands on queue tail) */
      qpos = qpos <= 0 ? queue.length - 1 : qpos - 1;
      goTo(queue[qpos], true);
      return true;
    }
    return false;
  }
  window.perivelleSetBgmPlaylist = function (config) {
    var source = config && Array.isArray(config.tracks) ? config.tracks : [];
    var enabled = !(config && config.enabled === false);
    /* dedupe by audio URL and by title (case/space-insensitive):
       the same BGM uploaded to both Works and Freebies plays once */
    var seenSrc = {}, seenTitle = {}, pool = [];
    (enabled ? source : []).forEach(function (item) {
      if (!item) return;
      var title = String(item.title || "").trim();
      var src = safeHttps(item.src);
      if (!title || !src) return;
      var titleKey = title.toLowerCase().replace(/\s+/g, " ");
      if (seenSrc[src] || seenTitle[titleKey]) return;
      seenSrc[src] = true; seenTitle[titleKey] = true;
      pool.push({
        id: String(item.id || ""), /* work/freebie identity: a CMS audio_url
           edit keeps the same id, so refresh can preserve playback */
        title: title, artist: String(item.artist || "").trim(),
        category: String(item.category || "").trim(),
        src: src, cover: safeHttps(item.cover), pool: true,
        normalizationGain: Number.isFinite(Number(item.normalizationGain)) ? Math.max(0.25, Math.min(2.5, Number(item.normalizationGain))) : 1
      });
    });
    var signature = (enabled ? "on|" : "off|") + pool.map(function (t) {
      return [t.src, t.title, t.artist, t.category, t.cover].join("~");
    }).join("|");
    if (signature === poolSignature) return; /* same pool re-published: never reset playback */
    poolSignature = signature;
    var prevTrack = currentTrack();
    var prevSrc = prevTrack ? prevTrack.src : "";
    var wasPlaying = !audio.paused && !audio.ended;
    var prevPos = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    var prevEnded = audio.ended, prevError = !!audio.error;
    var shouldAutoplay = window.perivelleAudioAutoplayPending === true;
    window.perivelleAudioAutoplayPending = false;
    /* play history survives a pool refresh: old indices are remapped
       by src into the new track list (entries whose file left the
       pool drop out; the current entry is kept at currentIdx even
       when its src changed). Without this, prev after a refresh
       jumped to the queue tail instead of the previous track */
    var oldTracks = tracks, oldHistory = playHistory, oldHpos = hpos;
    var remapHistory = function (newList, currentIdx) {
      var srcToIdx = {};
      newList.forEach(function (t, i) { if (srcToIdx[t.src] === undefined) srcToIdx[t.src] = i; });
      var out = [], newHpos = 0;
      oldHistory.forEach(function (oldIdx, i) {
        var t = oldTracks[oldIdx];
        var mapped = t ? srcToIdx[t.src] : undefined;
        if (mapped === undefined && i === oldHpos) mapped = currentIdx;
        if (mapped === undefined) return;
        if (out.length && out[out.length - 1] === mapped) {
          if (i === oldHpos) newHpos = out.length - 1;
          return;
        }
        out.push(mapped);
        if (i === oldHpos) newHpos = out.length - 1;
      });
      if (!out.length) { out = [currentIdx]; newHpos = 0; }
      playHistory = out; hpos = newHpos;
    };
    if (!pool.length) {
      if (prevTrack && !prevTrack.pool) {
        /* a Works/Selected/Freebies ad-hoc track is loaded: an empty
           or disabled BGM pool must not interrupt it */
        tracks = [prevTrack]; current = 0; queue = []; qpos = -1;
        remapHistory(tracks, 0);
        dock.dataset.empty = "false"; pEmpty.hidden = true;
        syncPlayer();
        return;
      }
      /* honest empty state: no invented track, controls disabled */
      tracks = []; current = -1; queue = []; qpos = -1; playHistory = []; hpos = -1;
      restoreCors();
      audio.pause(); audio.removeAttribute("src"); audio.load();
      dock.dataset.empty = "true";
      pTitle.textContent = window.PVText("player_no_bgm", "No BGM yet");
      setDockMeta(null);
      setDockCover(null);
      pEmpty.textContent = window.PVText("player_empty_slot", "AUDIO SLOT \u00b7 No BGM uploaded yet");
      pEmpty.hidden = false;
      syncPlayer();
      return;
    }
    tracks = pool;
    dock.dataset.empty = "false";
    pEmpty.hidden = true;
    var keepIdx = pool.findIndex(function (t) { return t.src === prevSrc; });
    if (keepIdx >= 0) {
      /* pool refreshed under a playing/paused track: keep that track
         current (position untouched), shuffle the rest behind it */
      var rest = poolIndices().filter(function (i) { return i !== keepIdx; });
      queue = [keepIdx].concat(shuffledQueue(rest, null));
      qpos = 0; remapHistory(tracks, keepIdx);
      loadTrack(keepIdx, wasPlaying || shouldAutoplay);
      return;
    }
    /* same work/freebie, new audio_url (CMS edit while sounding):
       identity survives the src change — keep playing/paused state
       and restore the position in the new file instead of dropping
       to a random queue head paused (CR ronde 1 MEDIUM). Works are
       normally reconciled in alt4-sections before this publish;
       this covers pool tracks with no open Works row (Freebies) */
    var keepIdIdx = prevTrack && prevTrack.id
      ? pool.findIndex(function (t) { return t.id && t.id === prevTrack.id; }) : -1;
    if (keepIdIdx >= 0) {
      var restId = poolIndices().filter(function (i) { return i !== keepIdIdx; });
      queue = [keepIdIdx].concat(shuffledQueue(restId, null));
      qpos = 0; remapHistory(tracks, keepIdIdx);
      loadTrack(keepIdIdx, wasPlaying || shouldAutoplay);
      if (!prevEnded && !prevError && prevPos > 0) pendingSeekSeconds = prevPos;
      return;
    }
    if (prevTrack && !prevTrack.pool) {
      /* pool refreshed under an ad-hoc track (e.g. a non-BGM Works
         category): keep it current and untouched, reshuffle the
         pool behind it; next/ended enter the queue, prev walks
         play history first, then the queue tail. The ad-hoc track
         never joins the pool. */
      tracks = pool.concat([prevTrack]);
      current = tracks.length - 1;
      queue = shuffledQueue(poolIndices(), null); qpos = -1;
      remapHistory(tracks, current);
      syncPlayer();
      return;
    }
    /* first play starts on a random BGM: the queue head is loaded
       (title/cover/duration shown) and play begins there */
    queue = shuffledQueue(poolIndices(), null);
    qpos = 0; playHistory = [queue[0]]; hpos = 0;
    loadTrack(queue[0], shouldAutoplay);
  };
  /* legacy name kept for any older caller; same shuffled playlist */
  window.perivelleSetAudioPlayer = window.perivelleSetBgmPlaylist;
  /* read-only state for QA/verification (public titles only) */
  window.perivelleBgmPlaylistState = function () {
    var title = function (i) { return tracks[i] ? tracks[i].title : null; };
    return {
      pool: poolIndices().map(title),
      queue: queue.map(title),
      history: playHistory.map(title),
      current: title(current),
      currentSrc: currentTrack() ? currentTrack().src : null,
      currentPool: currentTrack() ? currentTrack().pool === true : null,
      currentStopOnEnded: currentTrack() ? currentTrack().stopOnEnded === true : null,
      playing: !audio.paused && !audio.ended,
      paused: audio.paused, ended: audio.ended,
      error: dock.dataset.error === "true",
      crossOrigin: audio.crossOrigin, analyserConnected: analyserConnected
    };
  };
  /* Works (any category) / Selected Works / Freebies play buttons
     drive this one player — the only player site-wide. A clicked
     track that is in the BGM pool plays in place; any other track
     is appended as ad-hoc (pool:false, never joins the pool) and
     takes over, with next/prev/ended continuing into the shuffled
     BGM queue. Default click semantics toggle pause when the same
     src is already playing; Works passes { toggle:false } because
     its row owns the toggle and adoption of an already-playing
     track must not pause it, { autoplay:false } to refresh meta
     under a paused track, { refreshMeta:true } so the dock shows
     the clicked work's title/producer/category/cover even when the
     src was already known under other metadata, { forceAdhoc:true }
     from Works reconcile when a CMS category edit moved the open
     work out of the BGM pool — the sounding track becomes ad-hoc
     so the following pool publish preserves it untouched instead
     of dropping to a queue head. */
  function isAlertCategory(category) { return /alert/i.test(String(category || "")); }
  window.perivellePlayTrack = function (track, opts) {
    if (!track || !safeHttps(track.src)) return false;
    opts = opts || {};
    var src = safeHttps(track.src);
    var stopOnEnded = track.stopOnEnded === true || isAlertCategory(track.category);
    var idx = tracks.findIndex(function (t) { return t.src === src; });
    if (idx < 0) {
      tracks.push({ title: String(track.title || "Perivelle audio"), artist: String(track.artist || window.PVText("player_artist_default", "Perivelle Studio")), category: String(track.category || "").trim(), src: src, cover: safeHttps(track.cover), pool: false, stopOnEnded: stopOnEnded, normalizationGain: 1 });
      idx = tracks.length - 1;
    } else if (opts.refreshMeta) {
      if (opts.forceAdhoc) tracks[idx].pool = false;
      tracks[idx].title = String(track.title || tracks[idx].title);
      tracks[idx].artist = String(track.artist || tracks[idx].artist);
      tracks[idx].category = String(track.category || "").trim();
      tracks[idx].cover = safeHttps(track.cover);
      tracks[idx].stopOnEnded = stopOnEnded && !tracks[idx].pool;
    } else if (track.category) {
      if (opts.forceAdhoc) tracks[idx].pool = false;
      tracks[idx].stopOnEnded = stopOnEnded && !tracks[idx].pool;
    }
    dock.dataset.empty = "false"; pEmpty.hidden = true;
    if (idx === current && !audio.paused && opts.toggle !== false) {
      playIntent = false; audio.pause(); return true;
    }
    goTo(idx, opts.autoplay !== false);
    return true;
  };
  /* CMS deleted the loaded ad-hoc work (Works reconcile): drop it
     and load the queue head paused, so the dock never keeps
     describing a deleted file. Pool tracks are never dropped here. */
  window.perivelleClearAdhocTrack = function (src) {
    var t = currentTrack();
    if (!t || t.pool || t.src !== safeHttps(src)) return false;
    var drop = current;
    var remap = function (list) {
      return list.filter(function (i) { return i !== drop; })
        .map(function (i) { return i > drop ? i - 1 : i; });
    };
    tracks.splice(drop, 1);
    queue = remap(queue); playHistory = remap(playHistory);
    if (!tracks.length) {
      current = -1; qpos = -1; hpos = -1; playIntent = false;
      restoreCors();
      audio.pause(); audio.removeAttribute("src"); audio.load();
      dock.dataset.empty = "true"; dock.dataset.error = "false";
      pTitle.textContent = window.PVText("player_no_bgm", "No BGM yet");
      setDockMeta(null); setDockCover(null);
      pEmpty.textContent = window.PVText("player_empty_slot", "AUDIO SLOT \u00b7 No BGM uploaded yet");
      pEmpty.hidden = false;
      syncPlayer();
      return true;
    }
    qpos = Math.min(Math.max(qpos, 0), queue.length - 1);
    current = queue.length ? queue[qpos] : 0;
    playHistory = [current]; hpos = 0;
    loadTrack(current, false);
    return true;
  };
  window.perivelleOpenAudioPlayer = function () {
    dock.dataset.autoOpened = "true"; dock.dataset.collapsed = "false";
    dock.classList.add("is-open"); dock.classList.remove("is-hidden");
    return true;
  };
  window.perivelleScheduleAudioPlayerClose = function () {
    var closeAfter = function () {
      clearTimeout(autoCloseTimer);
      autoCloseTimer = setTimeout(function () {
        if (dock.dataset.autoOpened !== "true") return;
        dock.dataset.autoOpened = "false";
        dock.classList.remove("is-open");
        if (innerWidth <= 700 || !audio.paused) return; /* mobile dock stays; never hide while playing */
        dock.classList.add("is-hidden");
      }, 3000);
    };
    if (!audio.paused && !audio.ended) closeAfter();
    else audio.addEventListener("playing", closeAfter, { once: true });
  };
  window.perivellePlayAudio = function () {
    if (!currentTrack()) { window.perivelleAudioAutoplayPending = true; return false; }
    window.perivelleAudioAutoplayPending = false;
    playIntent = true;
    if (audio.error) { restoreCors(); audio.load(); } /* explicit play retries broken file CORS-clean */
    audio.play().catch(function () {
      pArtist.textContent = audio.error ? window.PVText("player_audio_load_error", "Audio could not be loaded") : window.PVText("player_tap_play", "Tap play to start audio");
      syncPlayer();
    });
    return true;
  };
  pPlay.addEventListener("click", function () {
    if (!currentTrack()) return;
    if (audio.paused) {
      playIntent = true;
      if (audio.error) { restoreCors(); audio.load(); } /* explicit replay retries a broken file CORS-clean */
      audio.play().catch(function () { pArtist.textContent = window.PVText("player_audio_play_error", "Audio could not be played. Check the file URL."); });
    } else { playIntent = false; audio.pause(); }
  });
  pPrev.addEventListener("click", function () { prevTrack(); });
  pNext.addEventListener("click", function () { nextTrack(true); });
  pSeek.addEventListener("input", function () {
    if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = audio.duration * (Number(pSeek.value) / 100);
  });
  volSlider.addEventListener("input", function () {
    volumeLevel = Math.max(0, Math.min(1, Number(volSlider.value) || 0));
    if (volumeLevel > 0) isMuted = false;
    syncVolume(); saveVolume();
  });
  volToggle.addEventListener("click", function () {
    if (isMuted || volumeLevel === 0) { if (volumeLevel === 0) volumeLevel = 0.72; isMuted = false; }
    else isMuted = true;
    syncVolume(); saveVolume();
  });
  audio.addEventListener("play", function () {
    dock.dataset.error = "false";
    dock.classList.remove("is-hidden"); /* a playing floating player is never left auto-hidden */
    startLoop(); syncPlayer();
  });
  /* analyser attaches on "playing", NOT "play": play fires on the
     attempt, before the resource is known good — attaching there
     poisoned the CORS retry for a first-click broken/CORS-blocked
     file (analyser connected, retry would be silent, so it had to
     fail honestly instead of playing direct). Playing only fires
     once data is actually rendering; a CORS-fallback source is
     then refused by setupAnalyser and keeps playing direct */
  audio.addEventListener("playing", function () {
    setupAnalyser();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(function () {});
    startLoop(); syncPlayer();
  });
  audio.addEventListener("pause", function () { stopLoop(); resetRibbon(); drawBars(); syncPlayer(); });
  audio.addEventListener("emptied", function () { stopLoop(); resetRibbon(); });
  audio.addEventListener("timeupdate", syncPlayer);
  audio.addEventListener("loadedmetadata", function () {
    /* pool-identity CMS refresh: seek the new file to where the old
       one was (clamped inside the new duration) */
    if (pendingSeekSeconds != null && Number.isFinite(audio.duration) && audio.duration > 0) {
      var pos = Math.min(pendingSeekSeconds, Math.max(0, audio.duration - 0.05));
      pendingSeekSeconds = null;
      try { audio.currentTime = pos; } catch (e) { /* seek race */ }
    }
    syncPlayer();
  });
  audio.addEventListener("ended", function () {
    stopLoop(); resetRibbon();
    var t = currentTrack();
    if (t && !t.pool && t.stopOnEnded) {
      /* Sound Alert finished: stop here, replayable, no surprise
         shuffle into the pool (owner 2026-12-21 16:35 WIB) */
      playIntent = false; drawBars();
    } else if (!audio.loop && nextTrack(true)) { /* ended: next in the shuffled queue */ }
    else { playIntent = false; drawBars(); }
    syncPlayer();
  });
  audio.addEventListener("error", function () {
    /* One CORS retry per track — but ONLY while the analyser has
       never attached. Before attachment, dropping crossorigin lets
       a valid CORS-blocked file play direct (audible; setupAnalyser
       refuses to attach to it, ribbon stays unavailable for that
       source). Once MediaElementSource is attached, the same retry
       would play SILENT through WebAudio while the UI claims
       playing (CR ronde 1 HIGH), so a CORS-blocked or broken file
       then fails honestly below with crossorigin left intact, and
       the next valid track recovers audibly. loadTrack restores
       crossorigin + resets corsRetriedSrc on every src change, so
       the retry never poisons later tracks either way. */
    if (currentTrack() && audio.crossOrigin === "anonymous" &&
        corsRetriedSrc !== currentTrack().src && !analyserConnected) {
      corsRetriedSrc = currentTrack().src;
      ribbonUnavailable = true; resetRibbon();
      var source = audio.src;
      audio.removeAttribute("crossorigin");
      audio.src = source; audio.load();
      pArtist.textContent = window.PVText("player_waveform_unavailable", "Audio mode · waveform unavailable for this source");
      /* the reload paused the element: resume if this track was
         meant to be sounding, otherwise a CORS-blocked but valid
         file would silently stop instead of playing */
      if (playIntent) audio.play().catch(function () {
        if (audio.error) { dock.dataset.error = "true"; pArtist.textContent = window.PVText("player_audio_load_error", "Audio could not be loaded"); }
        syncPlayer();
      });
      syncPlayer(); return;
    }
    /* final failure (broken file, the Collab pattern, or a
       CORS-blocked file after the analyser attached): honest text
       in this floating player, dataset.error lets the Works row
       label itself too — no second bar, no broken icon, and never
       a silent fake-playing state */
    dock.dataset.error = "true";
    if (currentTrack()) pArtist.textContent = window.PVText("player_audio_load_error", "Audio could not be loaded");
    syncPlayer();
  });
  syncVolume(); syncPlayer(); drawBars();

  /* ---------- welcome gate ---------- */
  var gate = $("#pvWelcomeGate");
  var preference = "";
  try { preference = localStorage.getItem("pv_audio_preference") || ""; } catch (e) {}
  if (preference === "on" || preference === "off") {
    document.documentElement.dataset.audio = preference;
    gate.remove();
    document.documentElement.classList.add("pv-welcome-complete");
  } else {
    /* loading cap: gate is interactive after 850ms at the latest,
       regardless of CMS/font load state */
    setTimeout(function () {
      gate.classList.add("is-ready");
      var loading = gate.querySelector(".pv-welcome-loading");
      if (loading) loading.hidden = true;
    }, 850);
    var toneCtx = null;
    function playWelcomeTone() {
      try {
        var Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        toneCtx = toneCtx || new Ctor();
        if (toneCtx.state === "suspended") toneCtx.resume();
        var now = toneCtx.currentTime;
        [523.25, 659.25, 783.99].forEach(function (freq, index) {
          var osc = toneCtx.createOscillator(), gain = toneCtx.createGain();
          osc.type = "sine"; osc.frequency.setValueAtTime(freq, now + index * 0.09);
          gain.gain.setValueAtTime(0.0001, now + index * 0.09);
          gain.gain.exponentialRampToValueAtTime(0.045, now + index * 0.09 + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.09 + 0.28);
          osc.connect(gain); gain.connect(toneCtx.destination);
          osc.start(now + index * 0.09); osc.stop(now + index * 0.09 + 0.3);
        });
      } catch (e) {}
    }
    var gateDone = false;
    function finishGate(mode) {
      if (gateDone) return;
      gateDone = true;
      try { localStorage.setItem("pv_audio_preference", mode); } catch (e) {}
      document.documentElement.dataset.audio = mode;
      gate.classList.add("is-leaving");
      if (mode === "on") {
        playWelcomeTone();
        window.perivelleOpenAudioPlayer();
        window.perivelleAudioAutoplayPending = true;
        window.perivelleScheduleAudioPlayerClose();
        window.perivellePlayAudio();
      }
      setTimeout(function () {
        gate.remove();
        document.documentElement.classList.add("pv-welcome-complete");
      }, reduced ? 0 : 360);
    }
    gate.querySelectorAll("[data-welcome-audio]").forEach(function (button) {
      button.addEventListener("click", function () { finishGate(button.dataset.welcomeAudio); });
    });
    document.addEventListener("keydown", function gateEsc(e) {
      if (e.key === "Escape" && document.body.contains(gate)) {
        finishGate("off");
        document.removeEventListener("keydown", gateEsc);
      }
    });
  }

  /* Esc closes drawer/contact (gate Esc handled above) */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (drawer.classList.contains("open")) closeDrawer();
    else if (!cpop.hidden) { closeContact(); ctrigger.focus(); }
    else closeMenu();
  });

  /* ---------- commission submit (exact live wiring) ---------- */
  var form = $("#customForm");
  var commissionSending = false;
  function setSubmitState(button, state, label) {
    button.dataset.state = state;
    button.setAttribute("aria-busy", state === "sending" ? "true" : "false");
    button.innerHTML = '<span class="submit-morph-icon" aria-hidden="true"></span><span class="submit-morph-label"></span>';
    button.querySelector(".submit-morph-label").textContent = label;
  }
  /* ---------- Turnstile (optional bot check) ----------
     Active only when the owner fills the pv-turnstile-site-key meta tag
     in index.html (and sets TURNSTILE_SECRET_KEY server-side). Empty key:
     no script is loaded, no widget shows, the form submits as before. */
  var turnstileMeta = document.querySelector('meta[name="pv-turnstile-site-key"]');
  var turnstileSiteKey = turnstileMeta ? String(turnstileMeta.getAttribute("content") || "").trim() : "";
  window.PV_TURNSTILE_SITE_KEY = turnstileSiteKey;
  var turnstileWidgetId = null;
  var turnstileToken = "";
  function resetTurnstile() {
    turnstileToken = "";
    if (turnstileWidgetId !== null && window.turnstile) {
      try { window.turnstile.reset(turnstileWidgetId); } catch (e) {}
    }
  }
  if (turnstileSiteKey) {
    var turnstileField = $("#turnstileField");
    if (turnstileField) turnstileField.hidden = false;
    var turnstileScript = document.createElement("script");
    turnstileScript.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    turnstileScript.async = true;
    turnstileScript.defer = true;
    turnstileScript.onerror = function () {
      var w = $("#turnstileWidget");
      if (w) w.textContent = "Verification could not load (network or ad-blocker). Please disable blockers for this site or contact Perivelle directly.";
    };
    turnstileScript.onload = function () {
      if (!window.turnstile) { turnstileScript.onerror(); return; }
      try {
      turnstileWidgetId = window.turnstile.render("#turnstileWidget", {
        sitekey: turnstileSiteKey,
        appearance: "interaction-only",
        theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
        callback: function (token) { turnstileToken = token || ""; },
        "expired-callback": function () { turnstileToken = ""; },
        "error-callback": function () { turnstileToken = ""; }
      });
      } catch (e) { turnstileScript.onerror(); }
    };
    document.head.appendChild(turnstileScript);
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (commissionSending) return;
    var f = e.currentTarget;
    if (!f.reportValidity()) return;
    var button = $("#submitCommission"), status = $("#customStatus");
    var data = Object.fromEntries(new FormData(f).entries());
    if (turnstileSiteKey) {
      var token = turnstileToken || data["cf-turnstile-response"] ||
        (window.turnstile && turnstileWidgetId !== null ? window.turnstile.getResponse(turnstileWidgetId) : "");
      if (!token) {
        status.textContent = "Please complete the verification check above, then send again.";
        return;
      }
      data["cf-turnstile-response"] = token;
    }
    commissionSending = true;
    button.disabled = true;
    setSubmitState(button, "sending", window.PVText("commission_send_button_sending", "Sending request…"));
    status.textContent = window.PVText("commission_sending_status", "Sending your commission request securely to Perivelle…");
    try {
      var response = await fetch("/api/commission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok || !result.ok) throw new Error(result.message || window.PVText("commission_send_error", "Your request could not be sent. Please try again."));
      var requestId = result.requestId || "confirmed", requestStatus = result.status || "Awaiting Review";
      status.textContent = "";
      document.getElementById("successRequestId").textContent = requestId;
      document.getElementById("successRequestStatus").textContent = requestStatus === "Awaiting Review" ? window.PVText("track_status_awaiting_review_label", requestStatus) : requestStatus;
      var successCopy = document.querySelector("#commissionSuccessDialog .success-copy");
      if (successCopy) successCopy.textContent = result.notificationPending
        ? window.PVText("commission_success_copy_pending", "Your brief has been saved successfully. Our team’s notification is delayed, but your Request ID is ready for tracking.")
        : window.PVText("commission_success_copy", "Thank you for choosing Perivelle. We’ve received your brief and will contact you on Discord after reviewing it.");
      setSubmitState(button, "sent", window.PVText("commission_request_received_button", "Request received ✓"));
      status.textContent = window.PVText("commission_success_status", "Request received. Your Request ID is {requestId}.", { requestId: requestId });
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        await new Promise(function (resolve) { setTimeout(resolve, 700); });
      f.reset();
      resetTurnstile();
      closeDrawer();
      var successDialog = document.getElementById("commissionSuccessDialog");
      if (successDialog && typeof successDialog.showModal === "function") successDialog.showModal();
      else status.textContent = window.PVText("commission_success_status", "Request received. Your Request ID is {requestId}.", { requestId: requestId });
    } catch (error) {
      resetTurnstile();
      setSubmitState(button, "error", window.PVText("commission_try_again_button", "Try again"));
      status.textContent = error.message || window.PVText("commission_send_error", "Your request could not be sent. Please try again.");
    } finally {
      commissionSending = false;
      button.disabled = false;
      if (button.dataset.state === "sent") setSubmitState(button, "idle", window.PVText("commission_send_commission_request", "Send commission request"));
    }
  });
  $("#copySuccessRequestId").addEventListener("click", async function () {
    var id = $("#successRequestId").textContent;
    try { await navigator.clipboard.writeText(id); this.textContent = window.PVText("commission_copied_button", "Copied ✓"); }
    catch (error) {
      this.textContent = window.PVText("commission_copy_select_button", "Select ID to copy");
      var range = document.createRange();
      range.selectNodeContents($("#successRequestId"));
      var selection = window.getSelection();
      selection.removeAllRanges(); selection.addRange(range);
    }
  });
  document.addEventListener("click", function (e) {
    var closer = e.target.closest && e.target.closest("[data-close]");
    if (closer) { var d = document.getElementById(closer.dataset.close); if (d && d.open) d.close(); }
  });

  /* ---------- track order (live endpoint + fields) ---------- */
  (function () {
    var tform = $("#trackForm"); if (!tform) return;
    var input = $("#trackRequestId"), button = $("#trackSubmit");
    var result = $("#trackResult"), message = $("#trackMessage");
    var order = ["Awaiting Review", "Quotation Sent", "Awaiting Payment", "In Production", "Revision", "Completed"];
    /* Display text only: order/enum keys above never change. */
    var statusKeys = {
      "Awaiting Review": "awaiting_review", "Quotation Sent": "quotation_sent",
      "Awaiting Payment": "awaiting_payment", "In Production": "in_production",
      "Revision": "revision", "Completed": "completed",
      "Waiting for client response": "waiting_client",
      "Demo ready — Awaiting feedback": "demo_feedback",
      "Preparing final delivery": "preparing_delivery",
      "On Hold": "on_hold", "Cancelled": "cancelled"
    };
    var labels = {
      "Awaiting Review": "Our team is reviewing your brief.",
      "Quotation Sent": "Your quotation has been prepared and sent.",
      "Awaiting Payment": "Your order is waiting for payment confirmation.",
      "In Production": "Your commission is currently being produced.",
      "Revision": "Your commission is in the agreed revision stage.",
      "Completed": "Your commission has been completed.",
      "Waiting for client response": "Waiting for client response",
      "Demo ready — Awaiting feedback": "Demo ready: Awaiting feedback",
      "Preparing final delivery": "Preparing final delivery",
      "On Hold": "Contact Perivelle for details",
      "Cancelled": "Contact Perivelle for details"
    };
    function statusLabel(status) {
      var k = statusKeys[status];
      return k ? window.PVText("track_status_" + k + "_label", status) : status;
    }
    function statusNote(status) {
      var k = statusKeys[status];
      return k ? window.PVText("track_status_" + k + "_note", labels[status] || "")
        : window.PVText("track_status_fallback_note", "Please contact Perivelle if you need more information.");
    }
    function dateLabel(value) {
      if (!value) return "–";
      var date = new Date(value);
      if (Number.isNaN(date.getTime())) return "–";
      return date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    }
    function render(data) {
      $("#trackResultId").textContent = data.requestId;
      $("#trackStatus").textContent = statusLabel(data.status);
      $("#trackStatusNote").textContent = data.statusNote || statusNote(data.status);
      var quote = $("#trackQuote");
      // Match the admin USD display without relabeling legacy quotes in other currencies.
      var rawPrice = String(data.quotedPrice == null ? "" : data.quotedPrice).trim();
      var usd = rawPrice.match(/^(?:\$\s?|USD\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s*USD)?$/i);
      quote.hidden = !rawPrice;
      var price = usd ? Number(usd[1].replace(/,/g, "") + "." + (usd[2] || "0")) : NaN;
      $("#trackQuotedPrice").textContent = Number.isFinite(price)
        ? price.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(price) ? 0 : 2 })
        : rawPrice;
      var quotation = $("#trackQuotation");
      quotation.hidden = !data.quotationNote;
      quotation.textContent = data.quotationNote || "";
      var links = $("#trackLinks");
      links.replaceChildren();
      [[window.PVText("track_preview_link", "Preview"), data.previewUrl], [window.PVText("track_final_delivery_link", "Final delivery"), data.deliveryUrl]].forEach(function (item) {
        if (!item[1]) return;
        try {
          var url = new URL(item[1]);
          if (url.protocol !== "https:" && url.protocol !== "http:") return;
          var a = document.createElement("a");
          a.href = url.href; a.target = "_blank"; a.rel = "noopener noreferrer";
          a.className = "track-resource-link"; a.textContent = item[0] + " ↗";
          links.appendChild(a);
        } catch (e) {}
      });
      links.hidden = !links.childNodes.length;
      $("#trackCreated").textContent = dateLabel(data.createdAt);
      $("#trackUpdated").textContent = dateLabel(data.updatedAt);
      var steps = $("#trackSteps");
      var currentIdx = order.indexOf(data.status);
      var timeline = Array.isArray(data.timeline) ? data.timeline : [];
      steps.innerHTML = order.map(function (status, index) {
        var event = timeline.slice().reverse().find(function (item) { return item.status === status; });
        var done = currentIdx >= 0 ? index < currentIdx : false;
        var active = index === currentIdx;
        var date = event ? dateLabel(event.at) : index === 0 ? dateLabel(data.createdAt) : done ? window.PVText("track_step_passed", "Passed") : window.PVText("track_step_pending", "Pending");
        return '<div class="track-step ' + (done ? "is-done " : "") + (active ? "is-current" : "") + '"><i>' + (done ? "✓" : String(index + 1).padStart(2, "0")) + "</i><b>" + esc(statusLabel(status)) + "</b><small>" + esc(date) + "</small></div>";
      }).join("");
      if (["Waiting for client response", "Demo ready — Awaiting feedback", "Preparing final delivery"].includes(data.status)) {
        steps.insertAdjacentHTML("beforeend", '<div class="track-step is-current"><i>!</i><b>' + esc(statusLabel(data.status)) + "</b><small>" + esc(dateLabel(data.updatedAt)) + "</small></div>");
      }
      if (data.status === "On Hold" || data.status === "Cancelled") {
        steps.insertAdjacentHTML("beforeend", '<div class="track-step is-current"><i>!</i><b>' + esc(statusLabel(data.status)) + "</b><small>" + esc(statusNote(data.status)) + "</small></div>");
      }
      var updates = Array.isArray(data.productionUpdates) ? data.productionUpdates : [];
      var updateSection = $("#trackProductionUpdates"), updateList = $("#trackProductionUpdateList");
      updateList.replaceChildren();
      updates.forEach(function (item) {
        var text = typeof item === "string" ? item : item.text || "";
        if (!text) return;
        var row = document.createElement("article");
        row.className = "track-production-update";
        var content = document.createElement("strong"); content.textContent = text;
        row.appendChild(content);
        if (item.at) { var date = document.createElement("small"); date.textContent = dateLabel(item.at); row.appendChild(date); }
        updateList.appendChild(row);
      });
      updateSection.hidden = !updateList.childNodes.length;
      result.hidden = false;
    }
    tform.addEventListener("submit", async function (event) {
      event.preventDefault();
      var id = input.value.trim();
      if (!id) { input.focus(); return; }
      button.disabled = true; button.textContent = window.PVText("track_checking_button", "Checking…");
      message.textContent = window.PVText("track_looking_up_status", "Looking up your commission securely…");
      result.hidden = true;
      try {
        var response = await fetch("/api/track-commission?id=" + encodeURIComponent(id), { cache: "no-store", headers: { "Accept": "application/json" } });
        var data = await response.json().catch(function () { return {}; });
        if (!response.ok || !data.ok) throw new Error(data.message || window.PVText("track_not_found_error", "We could not find that Request ID."));
        render(data); message.textContent = "";
      } catch (error) {
        message.textContent = error.message || window.PVText("track_not_found_error", "We could not find that Request ID.");
      } finally {
        button.disabled = false; button.textContent = window.PVText("track_track_request", "Track request");
      }
    });
    var initial = new URLSearchParams(location.search).get("id");
    if (initial) { input.value = initial.trim(); tform.requestSubmit(); }
  })();

  /* catalog shop deleted per owner order 2026-12-11; clear its orphaned storage keys */
  try { localStorage.removeItem("pv_cart"); localStorage.removeItem("pv_fav"); } catch (e) {}

  /* ---------- freebies render contract ---------- */
  /* alt4-sections.js owns window.perivelleRenderFreebies (live rule: every
     release_date <= today downloadable, artist + dates, player-bar rows).
     This stub only keeps the config-load call below safe if that script
     fails to load, the static empty state then stays, never a stale
     latest-only render. */
  window.perivelleFreebiesData = Array.isArray(window.perivelleFreebiesData) ? window.perivelleFreebiesData : [];
  window.perivelleRenderFreebies = function () {
    var empty = $("#freebiesEmpty"), title = $("#freebiesEmptyTitle"), text = $("#freebiesEmptyText");
    if (empty && title && text && !title.textContent) {
      title.textContent = window.PVText("freebies_no_drops_title", "No drops yet.");
      text.textContent = window.PVText("freebies_empty_text", "The first free drop is on its way, check back soon.");
      empty.hidden = false;
    }
  };

  /* ---------- commission status ---------- */
  /* ---------- site identity (Settings: site_identity) ----------
     Empty field / failed API = static HTML default, untouched.
     Text via textContent only; images HTTPS only. Hero untouched.
     Stage 2B2 priority, per field: published Website Content
     (content_<page>) > legacy site_identity > static HTML.
     A published null is an explicit reset: it removes the legacy
     value so the static default shows. An absent field is merely
     not customized and the legacy value still applies. */
  function effectiveIdentity(settings) {
    var merged = {};
    var legacy = settings && settings.site_identity;
    if (legacy && typeof legacy === "object") {
      Object.keys(legacy).forEach(function (k) { merged[k] = legacy[k]; });
    }
    if (settings && typeof settings === "object") {
      Object.keys(settings).forEach(function (key) {
        if (key.indexOf("content_") !== 0) return;
        var page = settings[key];
        if (!page || typeof page !== "object" || Array.isArray(page)) return;
        Object.keys(page).forEach(function (field) {
          var v = page[field];
          if (v === null) delete merged[field]; /* explicit reset */
          else if (typeof v === "string" && v.trim()) merged[field] = v.trim();
        });
      });
    }
    return merged;
  }
  function applyIdentity(idn) {
    if (!idn || typeof idn !== "object") return;
    var text = function (k, max) {
      var v = typeof idn[k] === "string" ? idn[k].trim() : "";
      return v && v.length <= max ? v : "";
    };
    $$("[data-identity]").forEach(function (el) {
      var key = el.getAttribute("data-identity");
      var v = text(key, key === "hero_tagline" ? 140 : 300);
      if (!v) return;
      if (key === "hero_tagline" && v === "Custom music and sound design for VTubers and creators.") {
        el.textContent = "";
        el.appendChild(document.createTextNode("Custom music and sound design"));
        el.appendChild(document.createElement("br"));
        el.appendChild(document.createTextNode("for VTubers and creators."));
      } else el.textContent = v;
    });
    $$("[data-identity-heading]").forEach(function (el) {
      var key = el.getAttribute("data-identity-heading");
      var main = text(key, 120), emText = text(key + "_em", 80);
      if (!main && !emText) return;
      var em = el.querySelector("em");
      if (emText && em) em.textContent = emText;
      if (main) {
        var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        var node;
        while ((node = walker.nextNode())) {
          if (em && em.contains(node)) continue;
          if (node.textContent.trim()) { node.textContent = main + " "; break; }
        }
      }
    });
    var year = $("[data-identity-year]");
    if (year) year.textContent = String(new Date().getFullYear());
    $$("[data-identity-img]").forEach(function (img) {
      var url = safeHttps(idn[img.getAttribute("data-identity-img")]);
      if (url) img.src = url;
    });
    var fav = $("[data-identity-favicon]"), favUrl = safeHttps(idn.favicon_url);
    if (fav && favUrl) { fav.href = favUrl; fav.removeAttribute("type"); }
    var touch = $("[data-identity-apple-touch]"), touchUrl = safeHttps(idn.apple_touch_url);
    if (touch && touchUrl) touch.href = touchUrl;
    var brandIcon = safeHttps(idn.brand_icon_url);
    if (brandIcon) window.__pvBrandIcon = brandIcon;
    /* Stage 2B-3 generic static text: replace only the first
       meaningful direct text node so icons/arrows/stars survive.
       textContent only — admin text can never inject markup. */
    window.__pvContentText = idn;
    var skipLink = $(".skip-link");
    if (skipLink) skipLink.textContent = window.PVText("system_skip_to_content", "Skip to content");
    $$("[data-content]").forEach(function (el) {
      var v = text(el.getAttribute("data-content"), 4000);
      if (!v) return;
      var node = Array.from(el.childNodes).find(function (n) {
        return n.nodeType === 3 && n.textContent.trim();
      });
      if (node) node.textContent = v;
      else if (!el.children.length) el.textContent = v;
    });
    $$("[data-content-attr]").forEach(function (el) {
      el.getAttribute("data-content-attr").split("|").forEach(function (spec) {
        var at = spec.indexOf(":");
        if (at < 1) return;
        var v = text(spec.slice(at + 1), 4000);
        if (v) el.setAttribute(spec.slice(0, at), v);
      });
    });
    /* SEO/social meta + current tab title (crawlers without JS keep
       the static HTML defaults, which stay the registry defaults). */
    var seoTitle = text("seo_title", 400), seoDesc = text("seo_description", 600);
    var ogTitle = text("seo_og_title", 400), ogDesc = text("seo_og_description", 600);
    var setMeta = function (sel, v) { var m = $(sel); if (m && v) m.setAttribute("content", v); };
    setMeta('meta[name="description"]', seoDesc);
    setMeta('meta[property="og:title"]', ogTitle || seoTitle);
    setMeta('meta[property="og:description"]', ogDesc || seoDesc);
    if (currentView) {
      document.title = window.PVText("seo_title_" + (currentView === "portfolio" ? "works" : currentView),
        currentView === "home" ? (seoTitle || TITLES.home) : (TITLES[currentView] || TITLES.home));
    }
    /* FAQ search index follows edited Q&A text. */
    $$("[data-faq-item]").forEach(function (item) {
      item.setAttribute("data-text", item.textContent.toLowerCase());
    });
    if (window.perivelleApplyFaqSearch) window.perivelleApplyFaqSearch();
    applyTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }

  function applyStatus(status) {
    if (typeof status === "string") {
      try { status = JSON.parse(status); } catch (e) { status = null; }
    }
    if (!status || typeof status !== "object") return;
    var clean = function (value, fallback) {
      var text = String(value == null ? "" : value).trim();
      return text || fallback;
    };
    var availability = clean(status.status, window.PVText("home_availability_status_fallback", "Status update soon"));
    var batch = clean(status.batch, window.PVText("home_availability_batch_fallback", "Batch details will appear here"));
    var slots = clean(status.slots, window.PVText("home_availability_slots_fallback", "Check back for available slots"));
    var card = $("#publicCommissionStatus");
    if (card) {
      $("#publicCommissionAvailability").textContent = availability;
      $("#publicCommissionBatch").textContent = batch;
      $("#publicCommissionSlots").textContent = slots;
      card.dataset.status = availability.toLowerCase();
      card.setAttribute("aria-label", window.PVText("home_availability_aria_template", "Commission availability, {status}, {batch}, {slots}", { status: availability, batch: batch, slots: slots }));
    }
    /* owner 2026-12-14: commission status lives ONLY in the hero
       overlay panel, no footer/drawer/view mirrors */
  }

  /* ---------- config load (live endpoints, parallel) ---------- */
  (async function () {
    try {
      var responses = await Promise.all([
        fetch("/api/site-config", { headers: { "Accept": "application/json" } }).catch(function () { return null; }),
        fetch("/api/public-cms?resource=all", { headers: { "Accept": "application/json" } }).catch(function () { return null; })
      ]);
      var legacyResponse = responses[0], cmsResponse = responses[1];
      var settings = {};
      if (legacyResponse && legacyResponse.ok) {
        var legacyPayload = await legacyResponse.json().catch(function () { return {}; });
        settings = legacyPayload.settings || {};
        /* Apply hero status immediately: it must not wait on (or be
           lost to) CMS projection / freebies / audio rendering below. */
        applyStatus(settings.commission_status);
        applyIdentity(effectiveIdentity(settings));
      }
      if (cmsResponse && cmsResponse.ok && window.perivelleApplyPublicCms) {
        var cmsPayload = await cmsResponse.json().catch(function () { return {}; });
        if (cmsPayload.ok && cmsPayload.data) {
          settings = window.perivelleApplyPublicCms(settings, cmsPayload.data);
          window.perivellePublicCmsData = cmsPayload.data;
          document.dispatchEvent(new CustomEvent("perivelle-public-cms-ready", { detail: cmsPayload.data }));
        }
      }
      /* total API failure: fall through with empty settings so every
         section renders its honest empty state instead of sticking */
      if ((!legacyResponse || !legacyResponse.ok) && (!cmsResponse || !cmsResponse.ok)) {
        console.warn("Public studio settings could not be loaded." + " Showing empty states.");
      }
      window.perivelleSiteSettings = settings;
      window.perivelleFreebiesData = Array.isArray(settings.freebies) ? settings.freebies : [];
      window.perivelleRenderFreebies(window.perivelleFreebiesData);
      /* Bottom player pool is NOT settings.audio_player.tracks any
         more (owner 2026-12-21): alt4-sections.js collects every
         BGM from Works + Freebies and calls perivelleSetBgmPlaylist
         on perivelle:settings-ready below. Only the audio_player
         enabled flag is still honoured there. */
      if (Array.isArray(settings.cms_services) && window.perivelleRenderCmsServices) {
        window.perivelleRenderCmsServices(settings.cms_services, settings.cms_service_packages || [], settings.cms_service_addons || []);
      }
      if (Array.isArray(settings.studio_producers)) {
        window.perivelleProducerData = settings.studio_producers.filter(function (p) { return p && p.active !== false; });
      }
      applyIdentity(effectiveIdentity(settings));
      applyStatus(settings.commission_status);
      var discordUrl = settings.studio_links && safeHttps(settings.studio_links.discord);
      if (discordUrl) window.DISCORD_URL = discordUrl;
      window.dispatchEvent(new CustomEvent("perivelle:contact-ready", { detail: settings.studio_links || {} }));
      document.dispatchEvent(new CustomEvent("perivelle:settings-ready", { detail: settings }));
    } catch (error) {
      console.warn("Public studio settings could not be loaded.");
    }
  })();

  /* ---------- Stardust global (owner correction 2026-12-16) ----
     No aurora anywhere. Sparkle/note particles along
     the cursor path on every view, canvas behind content
     (CSS z-index:-1), moving only: spawn is distance+speed
     throttled, particles drift up and fade, rAF stops idle.
     Palette Perivelle only: pale lavender-pink, lavender, deep
     violet; light theme soft plum. Fine-pointer move; touch
     tap leaves a brief burst. Reduced motion: never runs.
     DPR capped 1. Tab-hide cancels + clears. */
  (function stardust() {
    var dust = $(".stardust-canvas");
    if (!dust || reduced) return;
    var dctx = dust.getContext("2d");
    if (!dctx) return;
    var fine = window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches;
    var W = 0, H = 0;
    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      dust.width = W; dust.height = H;
      dust.style.width = W + "px"; dust.style.height = H + "px";
    }
    resize();
    window.addEventListener("resize", resize);
    var last = null, lastT = 0, raf = 0, prevFrame = 0;
    var particles = [], distSinceDust = 0;
    var DARK = [[255, 219, 242], [255, 158, 203], [205, 190, 255]]; /* V16: brighter on saturated purple */
    var LIGHT = [[196, 152, 198], [156, 122, 192], [112, 82, 162]];
    function cols() {
      return document.documentElement.dataset.theme === "light" ? LIGHT : DARK;
    }
    function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
    function spawnDust(x, y) {
      if (particles.length > 42) return;
      var C = cols(), c = C[Math.floor(Math.random() * 3)];
      particles.push({
        x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 14, vy: -16 - Math.random() * 26,
        life: 0, ttl: 700 + Math.random() * 500, size: 3.5 + Math.random() * 5.5,
        note: Math.random() < 0.3, c: c, rot: (Math.random() - 0.5) * 0.9
      });
      ensureLoop();
    }
    function drawDust(dt) {
      dctx.clearRect(0, 0, W, H);
      particles = particles.filter(function (p) { return p.life < p.ttl; });
      particles.forEach(function (p) {
        p.life += dt; p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000;
        p.vy -= 6 * dt / 1000;
        var k = p.life / p.ttl, a = Math.sin(Math.PI * Math.min(1, k)) * 0.85;
        dctx.save(); dctx.translate(p.x, p.y); dctx.rotate(p.rot);
        dctx.fillStyle = rgba(p.c, a);
        if (p.note) {
          dctx.font = p.size * 2.6 + "px Georgia,serif";
          dctx.textAlign = "center"; dctx.textBaseline = "middle";
          dctx.fillText("\u266a", 0, 0);
        } else {
          var sz = p.size * (0.7 + 0.5 * Math.sin(p.life * 0.02));
          dctx.beginPath();
          dctx.moveTo(0, -sz); dctx.quadraticCurveTo(0, 0, sz, 0);
          dctx.quadraticCurveTo(0, 0, 0, sz); dctx.quadraticCurveTo(0, 0, -sz, 0);
          dctx.quadraticCurveTo(0, 0, 0, -sz); dctx.fill();
        }
        dctx.restore();
      });
    }
    function loop(now) {
      raf = 0;
      var dt = Math.min(50, now - (prevFrame || now)); prevFrame = now;
      if (particles.length) drawDust(dt);
      if (particles.length) {
        raf = requestAnimationFrame(loop);
      } else {
        dctx.clearRect(0, 0, W, H); prevFrame = 0; /* rAF stops idle */
      }
    }
    function ensureLoop() {
      if (!raf && !document.hidden) { prevFrame = 0; raf = requestAnimationFrame(loop); }
    }
    function onMove(x, y) {
      var now = performance.now();
      if (last) {
        var dt = Math.max(1, now - lastT);
        var dist = Math.hypot(x - last.x, y - last.y);
        var speed = dist / dt * 1000;
        distSinceDust += dist;
        if (distSinceDust > 26 && speed > 80) {
          distSinceDust = 0; spawnDust(x, y);
        }
      }
      last = { x: x, y: y }; lastT = now;
    }
    window.addEventListener("pointermove", function (e) {
      if (!fine || e.pointerType === "touch") return;
      onMove(e.clientX, e.clientY);
    }, { passive: true });
    window.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch") {
        for (var j = 0; j < 8; j++) spawnDust(e.clientX, e.clientY);
        last = null;
      } else if (fine) {
        last = { x: e.clientX, y: e.clientY }; lastT = performance.now();
      }
    }, { passive: true });
    document.addEventListener("pointerleave", function () { last = null; });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0; particles = []; last = null;
        dctx.clearRect(0, 0, W, H);
      }
    });
    window.__stardust = {
      get particles() { return particles.length; },
      get rafRunning() { return !!raf; }
    };
  })();

  /* ---------- banner Night synthesis (owner 2026-12-16) ----------
     Vignette + sparse notes + hanging sparkle over the hero art.
     No aurora. Artwork never transforms; layer is
     pointer-events:none, status panel/nav/player clicks are
     never intercepted (drop only fires on bare hero). Reduced
     motion: nothing here runs (static CSS vignette only). rAF
     runs only while hero on screen, tab visible, and hanger
     still settling; it stops idle and is cancelled on
     scroll-away/view/tab hide. */
  (function bannerNight() {
    var fig = $(".hero-banner"), night = $(".hero-night");
    if (!fig || !night || reduced) return;
    var hanger = $(".hero-hanger", night),
        cable = $(".hero-cable", night), halo = $(".hero-halo", night),
        spark = $(".hero-spark", night);
    var fine = window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches;
    var glyphs = ["✦", "♪", "♫", "✧"];
    var mx = 0, my = 0, hx = 0, seeded = false;
    var prevFrame = 0;
    var lastSpawn = 0, lastX = 0, lastY = 0;
    var inView = false, rafId = 0, dropping = false, dropRaf = 0, dropTimers = [];
    function rect() { return fig.getBoundingClientRect(); }
    function restY() { var r = rect(); return r.width <= 640 ? 42 : r.height * .17; }
    function clearParticles() {
      $$(".hero-particle", night).forEach(function (p) { p.remove(); });
    }
    function spawn(x, y, burst) {
      if (night.querySelectorAll(".hero-particle").length >= 26) return;
      var p = document.createElement("i");
      p.className = "hero-particle";
      p.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
      p.style.left = x + "px"; p.style.top = y + "px";
      p.style.fontSize = (burst ? 20 + Math.random() * 12 : 16 + Math.random() * 10) + "px";
      p.style.setProperty("--dx", (Math.random() * 70 - 35) + "px");
      night.appendChild(p);
      setTimeout(function () { p.remove(); }, 2700);
    }
    function setDrop(dy) {
      var y = restY() + dy;
      spark.style.transform = "translate(-50%,-50%) translateY(" + dy + "px)";
      halo.style.transform = "translate(-50%,-50%) translateY(" + dy + "px)";
      cable.style.height = y + "px";
    }
    function cancelDrop() {
      if (dropRaf) cancelAnimationFrame(dropRaf);
      dropRaf = 0; dropping = false;
      dropTimers.forEach(clearTimeout); dropTimers = [];
      spark.style.transform = ""; halo.style.transform = ""; cable.style.height = "";
    }
    function drop() {
      if (dropping) return;
      dropping = true;
      var r = rect(), from = restY(), target = Math.max(from + 60, r.height * .52);
      var start = performance.now();
      function step(now) {
        var t = Math.min(1, (now - start) / 750), e = 1 - Math.pow(1 - t, 3);
        setDrop((target - from) * e);
        if (t < 1) { dropRaf = requestAnimationFrame(step); return; }
        for (var i = 0; i < 7; i++) {
          (function (i) {
            dropTimers.push(setTimeout(function () {
              spawn(hx + (Math.random() * 70 - 35), target + (Math.random() * 24 - 12), true);
            }, i * 70));
          })(i);
        }
        dropTimers.push(setTimeout(function () {
          var s2 = performance.now();
          function back(n2) {
            var t2 = Math.min(1, (n2 - s2) / 850), e2 = 1 - Math.pow(1 - t2, 3);
            setDrop((target - from) * (1 - e2));
            if (t2 < 1) { dropRaf = requestAnimationFrame(back); return; }
            cancelDrop();
          }
          dropRaf = requestAnimationFrame(back);
        }, 420));
      }
      dropRaf = requestAnimationFrame(step);
    }
    function place() {
      hanger.style.transform = "translateX(" + hx + "px)";
    }
    function loop(now) {
      rafId = 0;
      if (!inView || document.hidden) return;
      prevFrame = now;
      var r = rect(), center = r.width / 2, band = r.width * .18;
      var target = center + Math.max(-band, Math.min(band, (mx - center) * .55));
      var dh = target - hx;
      if (Math.abs(dh) < .5) {
        hx = target; place(); prevFrame = 0;
        return; /* settled: loop stops, pointermove restarts */
      }
      hx += dh * .06;
      place();
      rafId = requestAnimationFrame(loop);
    }
    function startLoop() {
      if (!seeded || rafId || !inView || document.hidden) return;
      prevFrame = 0;
      rafId = requestAnimationFrame(loop);
    }
    function stopAll() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0; prevFrame = 0;
      clearParticles();
      cancelDrop();
    }
    fig.addEventListener("pointermove", function (e) {
      if (!fine || e.pointerType === "touch") return;
      var r = rect();
      mx = e.clientX - r.left; my = e.clientY - r.top;
      if (!seeded) { hx = r.width / 2; seeded = true; }
      var now = performance.now();
      startLoop();
      var dist = Math.hypot(mx - lastX, my - lastY);
      if (now - lastSpawn > 170 && dist > 46) {
        spawn(mx, my, false); lastSpawn = now; lastX = mx; lastY = my;
      }
    });
    fig.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target.closest && e.target.closest("a,button,.hero-overlay")) return;
      var r = rect();
      mx = e.clientX - r.left; my = e.clientY - r.top;
      if (!seeded) { hx = r.width / 2; seeded = true; }
      startLoop();
      drop();
    });
    hx = rect().width / 2; place(); /* centred before first pointermove/tap */
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          inView = en.isIntersecting;
          if (inView) startLoop(); else stopAll();
        });
      }, { threshold: .05 }).observe(fig);
    } else { inView = true; startLoop(); }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stopAll(); else startLoop();
    });
    window.addEventListener("resize", function () {
      if (!dropping) cancelDrop();
      if (!seeded) { hx = rect().width / 2; place(); } else startLoop();
    });
    window.__heroNight = {
      get rafRunning() { return !!rafId; },
      get hangerX() { return hx; },
      get mouseX() { return mx; }
    };
  })();

  renderView(false);
})();
