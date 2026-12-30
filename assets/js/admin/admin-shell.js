/* Perivelle admin — Concept D shell binding (Stage 2).
   Shell controls only: sidebar collapse/groups, breadcrumb + single
   aria-selected sync, mobile bottom nav, account menu, theme icon,
   password visibility, availability chip label, collapsed tooltip.
   Page routing, auth, API and panel rendering stay in admin-inline.js /
   admin-cms.js untouched. This file renders no panel content and
   observes no panel DOM; the only observers mirror two existing shell
   indicators (availability text, commissions badge) into the topbar /
   bottom nav. */
(function () {
  "use strict";
  var ROUTES = {
    overview: ["Workspace", "Overview"],
    commissions: ["Workspace", "Commissions"],
    availability: ["Workspace", "Availability"],
    portfolio: ["Content", "Portfolio"],
    services: ["Content", "Services"],
    producers: ["Content", "Producers"],
    freebies: ["Content", "Freebies"],
    media: ["Media", "Media Library"],
    audio: ["Media", "Audio Player"],
    identity: ["Website", "Website Content"],
    links: ["Website", "Studio Links"],
    legal: ["Website", "Legal & Forms"],
    settings: ["Settings", "Settings"]
  };
  var HASH_ROUTE = {
    "": "overview", overview: "overview", home: "overview", today: "overview",
    orders: "commissions", freebies: "freebies", media: "media", audio: "audio",
    identity: "identity", links: "links", status: "availability",
    settings: "settings", legal: "legal"
  };
  var CMS_ROUTES = ["portfolio", "services", "producers"];
  var lastRoute = "overview";
  var pendingSettings = false;

  function items() { return Array.prototype.slice.call(document.querySelectorAll("#sidebar [data-shell-route]")); }
  function routeFromHash() {
    var hash = (location.hash || "").replace("#", "").toLowerCase();
    if (hash === "cms") return CMS_ROUTES.indexOf(lastRoute) >= 0 ? lastRoute : "portfolio";
    return HASH_ROUTE[hash] || "overview";
  }
  /* Exactly one sidebar item carries aria-selected="true". The existing
     showPage() marks every [data-tab] sharing a panel (Portfolio /
     Services / Producers, Availability / Settings); this sync runs
     after it and narrows that to the one Concept D route that is open.
     Legal (#legal) and CMS (#cms) stay distinct routes. */
  function syncShell(route) {
    route = ROUTES[route] ? route : routeFromHash();
    lastRoute = route;
    items().forEach(function (el) {
      el.setAttribute("aria-selected", String(el.dataset.shellRoute === route));
    });
    document.querySelectorAll("[data-shell-nav]").forEach(function (el) {
      if (el.dataset.shellNav === route) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
    var group = document.getElementById("crumbGroup");
    var current = document.getElementById("crumbCurrent");
    if (group) group.textContent = ROUTES[route][0];
    if (current) current.textContent = ROUTES[route][1];
  }
  function syncSoon(route) { setTimeout(function () { syncShell(route); }, 0); }

  items().forEach(function (el) {
    el.addEventListener("click", function () {
      var route = el.dataset.shellRoute;
      lastRoute = route;
      if (route === "settings") {
        /* Settings has no panel of its own yet: it opens the existing
           status panel through the long-standing #settings hash alias.
           The existing data-tab handler first writes #status; the
           pending flag keeps the breadcrumb from flickering through
           Availability on that intermediate hashchange. */
        pendingSettings = true;
        setTimeout(function () {
          if ((location.hash || "").toLowerCase() !== "#settings") location.hash = "settings";
          pendingSettings = false;
          syncShell("settings");
        }, 0);
      } else {
        syncSoon(route);
      }
    });
  });
  window.addEventListener("hashchange", function () {
    var hash = (location.hash || "").replace("#", "").toLowerCase();
    if (pendingSettings && hash === "status") return;
    syncShell();
  });
  /* load() calls showPage() after data arrives, with no hashchange;
     re-narrow aria-selected once the dashboard reports loaded. */
  document.addEventListener("admin-dashboard-loaded", function () { syncSoon(); });
  /* In-page jumps (Overview actions, site subnav, Ctrl K results)
     can switch panels without a sidebar click. */
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-site-go],[data-ov-filter],[data-ov-viewall],[data-ov-order],[data-ov-action],[data-ov-health],#overviewStatusCard,#cmdResults")) {
      setTimeout(function () { syncShell(); }, 60);
    }
  });

  /* Sidebar groups collapse independently; a collapsed rail always
     shows every icon regardless of group state (CSS). */
  document.querySelectorAll("[data-shell-group]").forEach(function (head) {
    head.addEventListener("click", function () {
      var group = head.closest(".side-group");
      var closed = group.classList.toggle("is-closed");
      head.setAttribute("aria-expanded", String(!closed));
    });
  });

  /* One toggle, three widths: desktop collapses to the icon rail,
     tablet/mobile keep the existing drawer behaviour in
     admin-inline.js (nav-open + scrim + focus). The existing burger
     listener runs first; on desktop this handler then undoes the
     drawer class it set and applies collapse instead. */
  var burger = document.getElementById("navBurger");
  function syncBurger() {
    if (!burger) return;
    if (window.innerWidth > 900) {
      var collapsed = document.body.classList.contains("side-collapsed");
      burger.setAttribute("aria-expanded", String(!collapsed));
      burger.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
    } else {
      var open = document.body.classList.contains("nav-open");
      burger.setAttribute("aria-expanded", String(open));
      burger.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    }
    var more = document.getElementById("bottomMore");
    if (more) more.setAttribute("aria-expanded", String(document.body.classList.contains("nav-open")));
  }
  if (burger) {
    burger.addEventListener("click", function () {
      if (window.innerWidth > 900) {
        document.body.classList.remove("nav-open");
        document.body.classList.toggle("side-collapsed");
        hideTooltip();
      }
      syncSoonBurger();
    });
  }
  function syncSoonBurger() { setTimeout(syncBurger, 0); }
  ["navClose", "navScrim"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("click", syncSoonBurger);
  });
  window.addEventListener("resize", syncBurger);

  /* Mobile bottom nav reuses the sidebar items, so the existing
     routing, dirty-changes guard and CMS lazy-load all still apply. */
  document.querySelectorAll("[data-shell-nav]").forEach(function (el) {
    el.addEventListener("click", function () {
      var target = document.querySelector('#sidebar [data-shell-route="' + el.dataset.shellNav + '"]');
      if (target) target.click();
    });
  });
  var more = document.getElementById("bottomMore");
  if (more && burger) more.addEventListener("click", function () { burger.click(); syncSoonBurger(); });

  /* Availability chip reads the one saved source
     (settings.commission_status, same as Overview) and jumps to
     Availability. It never mirrors the unsaved form preview, reads
     no API and writes no settings. */
  var chip = document.getElementById("availChip");
  var chipText = document.getElementById("availChipText");
  var pvAvailability = document.getElementById("pvAvailability");
  function syncAvail() {
    if (!chip) return;
    var value = "Availability";
    try {
      if (typeof ovLoadedAt !== "undefined" && ovLoadedAt) {
        value = (settings.commission_status || {}).status || "Open";
      }
    } catch (e) { /* inline data not ready yet; keep the neutral label */ }
    if (chipText && chipText.textContent !== value) chipText.textContent = value;
    if (chip.dataset.avail !== value) chip.dataset.avail = value;
  }
  document.addEventListener("admin-dashboard-loaded", syncAvail);
  if (chip) {
    chip.addEventListener("click", function () {
      var target = document.querySelector('#sidebar [data-shell-route="availability"]');
      if (target) target.click();
    });
    syncAvail();
    if (pvAvailability && window.MutationObserver) {
      new MutationObserver(syncAvail).observe(pvAvailability, { childList: true, characterData: true, subtree: true });
    }
  }

  /* Bottom-nav badge mirrors the existing commissions badge. */
  var ordersBadge = document.getElementById("ordersBadge");
  var bottomBadge = document.getElementById("bottomOrdersBadge");
  function syncBadge() {
    if (!ordersBadge || !bottomBadge) return;
    if (bottomBadge.textContent !== ordersBadge.textContent) bottomBadge.textContent = ordersBadge.textContent;
    if (bottomBadge.hidden !== ordersBadge.hidden) bottomBadge.hidden = ordersBadge.hidden;
  }
  if (ordersBadge && bottomBadge && window.MutationObserver) {
    syncBadge();
    new MutationObserver(syncBadge).observe(ordersBadge, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  }

  /* Account menu: Track Order + the existing Sign out button. */
  var accountBtn = document.getElementById("accountMenuBtn");
  var accountMenu = document.getElementById("accountMenu");
  function closeAccount() {
    if (!accountMenu || accountMenu.hidden) return;
    accountMenu.hidden = true;
    if (accountBtn) accountBtn.setAttribute("aria-expanded", "false");
  }
  if (accountBtn && accountMenu) {
    accountBtn.addEventListener("click", function () {
      var open = accountMenu.hidden;
      accountMenu.hidden = !open;
      accountBtn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".account-wrap")) closeAccount();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !accountMenu.hidden) { closeAccount(); accountBtn.focus(); }
    });
    accountMenu.addEventListener("click", function (e) {
      if (e.target.closest(".account-item")) closeAccount();
    });
  }
  var sideSignout = document.querySelector("[data-shell-signout]");
  if (sideSignout) {
    sideSignout.addEventListener("click", function () {
      var logout = document.getElementById("logoutTop");
      if (logout) logout.click();
    });
  }

  /* Theme toggle keeps its existing listener + pv_admin_theme storage;
     this only swaps the text glyph it writes for an SVG icon. */
  var themeToggle = document.getElementById("themeToggle");
  var SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>';
  function syncThemeIcon() {
    if (!themeToggle) return;
    var light = document.documentElement.dataset.theme === "light";
    themeToggle.innerHTML = light ? MOON : SUN;
    themeToggle.setAttribute("aria-label", light ? "Switch to dark theme" : "Switch to light theme");
    themeToggle.title = light ? "Switch to dark theme" : "Switch to light theme";
  }
  if (themeToggle) {
    syncThemeIcon();
    themeToggle.addEventListener("click", syncThemeIcon);
  }

  /* Password visibility only; the sign-in form and auth flow are
     unchanged. */
  var password = document.getElementById("password");
  var passwordToggle = document.getElementById("passwordToggle");
  var EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16"/><path d="M9.9 5.2A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3 3.9M6.1 6.6A16.6 16.6 0 0 0 2.5 12S6 19 12 19c1.2 0 2.3-.3 3.3-.7"/></svg>';
  if (password && passwordToggle) {
    passwordToggle.addEventListener("click", function () {
      var show = password.type === "password";
      password.type = show ? "text" : "password";
      passwordToggle.innerHTML = show ? EYE_OFF : EYE;
      passwordToggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
      password.focus();
    });
  }

  /* Collapsed-rail tooltip (fixed position, so the scrolling sidebar
     cannot clip it). Labels remain available via aria-label. */
  var tooltip = document.getElementById("shellTooltip");
  function hideTooltip() { if (tooltip) tooltip.hidden = true; }
  function showTooltip(el) {
    if (!tooltip || !document.body.classList.contains("side-collapsed") || window.innerWidth <= 900) return;
    var rect = el.getBoundingClientRect();
    tooltip.textContent = el.dataset.tooltip || "";
    tooltip.style.left = (rect.right + 10) + "px";
    tooltip.style.top = (rect.top + rect.height / 2) + "px";
    tooltip.hidden = false;
  }
  document.querySelectorAll("#sidebar [data-tooltip]").forEach(function (el) {
    el.addEventListener("mouseenter", function () { showTooltip(el); });
    el.addEventListener("mouseleave", hideTooltip);
    el.addEventListener("focus", function () { showTooltip(el); });
    el.addEventListener("blur", hideTooltip);
    el.addEventListener("click", hideTooltip);
  });
  window.addEventListener("scroll", hideTooltip, true);

  syncShell();
  syncBurger();
})();
