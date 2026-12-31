/* Perivelle admin — Website Content editor (Stage 2B2, Concept D).
   Takes over renderIdentity() from admin-inline.js when the shared
   PV_CONTENT_REGISTRY is present; without it the legacy identity
   editor renders unchanged. Loaded after admin-inline.js and before
   admin-stage6/7, so it deliberately avoids every legacy identity
   selector those layers hijack (#saveIdentity, [data-identity-*],
   #identityDirty): Stage 7's save/upload interceptors and the
   pvSimplify identity tools must never see this editor's controls.
   The one legacy hook kept is a hidden .pv-idn-tools sentinel, which
   stops pvSimplify injecting its Changed/Most-edited toolbar here.

   Data contract (api/admin-data.js), loaded lazily (F-04): the
   dashboard load never waits on Website Content, drafts load when
   this editor is first opened, and a page's version history loads
   only when that history is expanded.
   - GET  /api/admin-data?resource=website-content
       -> { settings, contentDrafts[] }
     draft:   { page_key, content, base_version, draft_version, updated_at }
   - GET  /api/admin-data?resource=content-versions&page=<page>
       -> { page, contentVersions[] }
     version: { page_key, version_number, content, published_by, published_at }
   - PATCH { kind:"content-save-draft", page, content, expectedDraftVersion }
       -> { draftVersion }
   - PATCH { kind:"content-publish", page, expectedDraftVersion, expectedBaseVersion }
       -> { versionNumber } (older shape { version, draftVersion } also read)
   - PATCH { kind:"content-restore", page, versionNumber, expectedDraftVersion }
       -> { draftVersion } (content taken from the loaded version row)
   A page's starting text is its draft, else published
   settings["content_<page>"], else legacy settings.site_identity,
   else the registry default shown as placeholder. Empty field =
   not customized here, so the legacy value (or default) applies and
   the field is omitted from the saved snapshot. Reset is different:
   it stores an explicit null that forces the default over any
   legacy value. Preview, publish result and the public renderer
   all resolve absent-vs-null the same way (F-02).
   Typing during a slow save/publish/restore/upload is never lost:
   each request works from a snapshot taken when it started and
   newer edits stay in the editor as unsaved changes (F-01).
   All admin values reach the DOM through textContent / value / src
   properties only — no innerHTML anywhere in this file. */
(function () {
  "use strict";

  var originalRenderIdentity = typeof window.renderIdentity === "function"
    ? window.renderIdentity : null;
  var originalGotoIdentity = typeof window.gotoIdentity === "function"
    ? window.gotoIdentity : null;

  function registry() {
    var r = window.PV_CONTENT_REGISTRY;
    return r && Array.isArray(r.pages) && r.pages.length ? r : null;
  }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function btn(cls, text) {
    var b = el("button", cls, text);
    b.type = "button";
    return b;
  }
  function isObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function str(v) { return typeof v === "string" ? v : ""; }
  function intOr(v, fallback) {
    var n = Number(v);
    return Number.isSafeInteger(n) && n >= 0 ? n : fallback;
  }
  function toast(message, type) {
    if (typeof window.showToast === "function") window.showToast(message, type);
    var g = document.getElementById("globalMessage");
    if (g) g.textContent = message;
  }

  var PAGE_DESC = {
    general: "Brand name, slogan, logo and icons used across the site.",
    welcome: "The welcome gate visitors see first.",
    home: "Hero line, section headings and the bottom call to action.",
    studio: "Studio section heading and description.",
    footer: "Footer description and copyright name.",
    works: "Works section heading and description.",
    services: "Services section heading and description.",
    commission: "Commission section heading and description.",
    track: "Track-order section heading and description.",
    freebies: "Freebies section heading and description.",
    faq: "FAQ section heading and description.",
    license: "License section heading and description.",
    navigation: "Navbar, mobile menu and contact menu labels.",
    player: "Audio player labels, empty states and error messages.",
    system: "Theme tooltip and site-wide system messages.",
    seo: "Browser title, search description and social share text."
  };
  var PRIMARY = ["general", "welcome", "navigation", "home", "works", "services", "studio", "commission", "track", "freebies", "faq", "license", "footer", "player", "system", "seo"];

  function pageLabel(page) {
    if (page.key === "general" && (!page.label || page.label === "General")) {
      return "General & Branding";
    }
    return page.label || page.key;
  }
  function orderedPages() {
    var pages = registry().pages.slice();
    pages.sort(function (a, b) {
      var ai = PRIMARY.indexOf(a.key), bi = PRIMARY.indexOf(b.key);
      if (ai !== -1 || bi !== -1) {
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      }
      return 0; /* stable: registry order for the rest */
    });
    return pages;
  }
  function isImageField(field) {
    return field.type === "image" ||
      (/image|icon|logo|mascot|favicon|banner|cover|photo/i.test(field.key + " " + (field.label || "")) &&
        (field.type === "url" || /_url$/.test(field.key)));
  }

  /* ---------------- state ---------------- */
  var S = {
    loaded: false,
    loading: false,
    loadError: "",
    settings: {},
    drafts: {},      /* pageKey -> draft row */
    versions: {},    /* pageKey -> [version rows, newest first] (lazy) */
    versionsState: {}, /* pageKey -> "" | "loading" | "loaded" | "error" */
    versionsSeq: {},   /* pageKey -> request sequence (stale-response guard) */
    versionsFor: {},   /* pageKey -> published version the cache belongs to */
    versionsPendingFor: {}, /* pageKey -> base_version when load started */
    historyOpen: {},   /* pageKey -> true while its history panel is open */
    fetchSeq: 0,       /* drafts-refresh sequence (stale-response guard) */
    pages: {},       /* pageKey -> page state */
    selected: null,
    previewMode: "desktop",
    busy: "",        /* "", "save", "publish", "restore", "upload" */
    notice: null,    /* { kind: "ok"|"error"|"conflict", text, page } */
    root: null,
    refs: {},
    lastFetchAt: 0
  };

  function pageState(page) {
    if (!S.pages[page.key]) {
      S.pages[page.key] = {
        page: page,
        values: {},
        saved: {},
        resets: {},      /* fieldKey -> true: explicit reset to default */
        savedResets: {},
        published: null, /* canonical published content, or null if none */
        source: "default",
        draftVersion: 0,
        baseVersion: 0,
        publishedVersion: 0,
        draftUpdatedAt: ""
      };
      page.fields.forEach(function (f) {
        S.pages[page.key].values[f.key] = "";
        S.pages[page.key].saved[f.key] = "";
      });
    }
    return S.pages[page.key];
  }
  function snapshotFrom(page, content) {
    var out = {};
    page.fields.forEach(function (f) {
      out[f.key] = isObj(content) ? str(content[f.key]) : "";
    });
    return out;
  }
  function resetsFrom(page, content) {
    var out = {};
    if (isObj(content)) {
      page.fields.forEach(function (f) {
        if (content[f.key] === null) out[f.key] = true;
      });
    }
    return out;
  }
  /* Canonical stored content for a values+resets pair: trimmed
     non-empty strings, null for explicit resets, absent otherwise. */
  function contentFrom(page, values, resets) {
    var out = {};
    page.fields.forEach(function (f) {
      var v = (values[f.key] || "").trim();
      if (v) out[f.key] = v;
      else if (resets && resets[f.key]) out[f.key] = null;
    });
    return out;
  }
  function legacyValue(fieldKey) {
    var legacy = isObj(S.settings.site_identity) ? S.settings.site_identity : {};
    return str(legacy[fieldKey]).trim();
  }
  /* What visitors effectively get for one field, resolved exactly
     like the public renderer: custom value, else explicit reset
     forces the default, else the legacy Stage 1 value, else default. */
  function effectiveValue(st, field) {
    var v = (st.values[field.key] || "").trim();
    if (v) return v;
    if (st.resets[field.key]) return field.default || "";
    return legacyValue(field.key) || field.default || "";
  }
  function fieldKind(st, field) {
    if ((st.values[field.key] || "").trim()) return "custom";
    if (st.resets[field.key]) return "reset";
    if (legacyValue(field.key)) return "legacy";
    return "default";
  }
  function dirtyCount(st) {
    return st.page.fields.filter(function (f) {
      return (st.values[f.key] || "").trim() !== (st.saved[f.key] || "").trim() ||
        !!st.resets[f.key] !== !!st.savedResets[f.key];
    }).length;
  }
  /* F-03: a page is Published only when the saved draft content is
     identical to the published content. Unsaved typing and a saved
     draft that differs both say so instead. */
  function publicationStatus(st) {
    if (dirtyCount(st) > 0) return "unsaved";
    if (st.published && registry() &&
        registry().contentEquals(st.page.key,
          contentFrom(st.page, st.saved, st.savedResets), st.published)) {
      return "published";
    }
    if (st.source === "draft") return "draft";
    return st.source; /* "published" | "legacy" | "default" */
  }
  function statusLabel(st) {
    var status = publicationStatus(st);
    if (status === "published") {
      return "Published" + (st.publishedVersion ? " · Version " + st.publishedVersion : "");
    }
    if (status === "draft") return "Draft saved · not published";
    if (status === "legacy") return "Current website text";
    return "Showing defaults";
  }
  function anyDirty() {
    return Object.keys(S.pages).some(function (k) { return dirtyCount(S.pages[k]) > 0; });
  }
  function selectedState() {
    var page = orderedPages().filter(function (p) { return p.key === S.selected; })[0]
      || orderedPages()[0];
    S.selected = page.key;
    return pageState(page);
  }

  function versionNumberOf(row) {
    return row ? intOr(row.version_number != null ? row.version_number : row.version, 0) : 0;
  }
  function draftBaseVersion(draft) {
    if (!draft) return null;
    var v = draft.base_version != null ? draft.base_version : draft.baseVersion;
    return v == null ? null : intOr(v, 0);
  }
  /* F-05: drop a page's cached history (bumping its request sequence
     so an in-flight older response cannot repopulate it) and reload
     immediately when that page's history panel is open. Unsaved
     editor values are never touched here. */
  function invalidateVersions(pageKey) {
    S.versionsSeq[pageKey] = (S.versionsSeq[pageKey] || 0) + 1;
    delete S.versions[pageKey];
    delete S.versionsFor[pageKey];
    delete S.versionsPendingFor[pageKey];
    S.versionsState[pageKey] = "";
    if (S.historyOpen[pageKey]) loadVersions(pageKey, true);
  }

  /* Rebuild one page's state from server data. Dirty pages keep their
     in-progress values unless forced (conflict reload / restore). */
  function applyPageFromServer(page, force) {
    var st = pageState(page);
    var draft = S.drafts[page.key] || null;
    var versions = S.versions[page.key] || [];
    var publishedRaw = S.settings["content_" + page.key];
    st.published = isObj(publishedRaw) && registry()
      ? registry().normalizeContent(page.key, publishedRaw) : null;
    /* F-05: the latest draft.base_version is the published-version
       reference whenever the server sent one; cached history can be
       stale after another admin session publishes, so it is only a
       fallback when no draft row is available. */
    var serverBase = draftBaseVersion(draft);
    if (serverBase != null) {
      st.publishedVersion = serverBase;
    } else if (versions.length) {
      st.publishedVersion = versionNumberOf(versions[0]);
    } else if (!st.published) {
      st.publishedVersion = 0;
    }
    if (!force && dirtyCount(st) > 0) return;
    var legacy = isObj(S.settings.site_identity) ? S.settings.site_identity : {};
    if (draft && isObj(draft.content)) {
      st.values = snapshotFrom(page, draft.content);
      st.resets = resetsFrom(page, draft.content);
      st.source = "draft";
      st.draftVersion = intOr(draft.draft_version != null ? draft.draft_version : draft.draftVersion, 0);
      st.baseVersion = intOr(draft.base_version != null ? draft.base_version : draft.baseVersion, st.publishedVersion);
      st.draftUpdatedAt = str(draft.updated_at || draft.updatedAt);
    } else if (isObj(publishedRaw)) {
      st.values = snapshotFrom(page, publishedRaw);
      st.resets = resetsFrom(page, publishedRaw);
      st.source = "published";
      st.draftVersion = 0;
      st.baseVersion = st.publishedVersion;
      st.draftUpdatedAt = "";
    } else if (page.fields.some(function (f) { return str(legacy[f.key]); })) {
      st.values = snapshotFrom(page, legacy);
      st.resets = {};
      st.source = "legacy";
      st.draftVersion = 0;
      st.baseVersion = st.publishedVersion;
      st.draftUpdatedAt = "";
    } else {
      st.values = snapshotFrom(page, null);
      st.resets = {};
      st.source = "default";
      st.draftVersion = 0;
      st.baseVersion = st.publishedVersion;
      st.draftUpdatedAt = "";
    }
    st.saved = Object.assign({}, st.values);
    st.savedResets = Object.assign({}, st.resets);
  }

  function applyServerData(data, forcePages) {
    S.settings = isObj(data.settings) ? data.settings : {};
    S.drafts = {};
    (Array.isArray(data.contentDrafts) ? data.contentDrafts : []).forEach(function (row) {
      if (isObj(row)) S.drafts[row.page_key || row.page || row.key] = row;
    });
    /* Version history is fetched per page on demand; a drafts refresh
       must not wipe history that is already loaded. */
    if (Array.isArray(data.contentVersions)) {
      S.versions = {};
      data.contentVersions.forEach(function (row) {
        if (!isObj(row)) return;
        var key = row.page_key || row.page || row.key;
        if (!S.versions[key]) S.versions[key] = [];
        S.versions[key].push(row);
      });
      Object.keys(S.versions).forEach(function (key) {
        S.versions[key].sort(function (a, b) {
          return intOr(b.version_number != null ? b.version_number : b.version, 0) -
            intOr(a.version_number != null ? a.version_number : a.version, 0);
        });
      });
    }
    /* F-05: if the server's published version for a page moved since
       its history was cached (another admin session published),
       invalidate that cache; an open history panel reloads at once.
       Compare against the version the cache was loaded for, falling
       back to the cache's newest row. */
    orderedPages().forEach(function (page) {
      var serverBase = draftBaseVersion(S.drafts[page.key] || null);
      if (serverBase == null) return;
      var cachedFor = S.versionsFor[page.key] != null
        ? S.versionsFor[page.key] : S.versionsPendingFor[page.key];
      if (cachedFor == null && (S.versions[page.key] || []).length) {
        cachedFor = versionNumberOf(S.versions[page.key][0]);
      }
      var hasCache = S.versionsState[page.key] === "loaded" ||
        S.versionsState[page.key] === "loading" || cachedFor != null;
      if (hasCache && cachedFor !== serverBase) invalidateVersions(page.key);
    });
    orderedPages().forEach(function (page) {
      applyPageFromServer(page, !!(forcePages && forcePages[page.key]));
    });
    S.loaded = true;
    S.loadError = "";
    S.lastFetchAt = Date.now();
  }

  /* Own fetch wrapper: the shared api() helper drops the HTTP status,
     and conflict (409) handling needs it. */
  function contentApi(method, body, path) {
    return fetch(path || "/api/admin-data", {
      method: method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.ok !== true) {
          var err = new Error(d.message || "Something went wrong. Your change may not have been saved.");
          err.status = r.status;
          err.code = d.code || "";
          throw err;
        }
        return d;
      });
    });
  }
  function isConflict(err) {
    return err && (err.status === 409 ||
      /changed since you loaded|conflict|stale|out of date|version mismatch/i.test(err.message || ""));
  }

  /* Lazy drafts load (F-04). opts.quiet is the post-publish refresh:
     publish already synced local state deterministically, so a
     refresh failure there must not raise a load-error banner or
     clobber the publish notice. */
  function fetchData(forcePages, opts) {
    var quiet = !!(opts && opts.quiet);
    var seq = ++S.fetchSeq;
    S.loading = true;
    renderChrome();
    return contentApi("GET", null, "/api/admin-data?resource=website-content")
      .then(function (data) {
        if (seq !== S.fetchSeq) return false; /* newer refresh won */
        applyServerData(data, forcePages);
        S.loading = false;
        renderAllPreservingFocus();
        return true;
      }).catch(function (err) {
        if (seq !== S.fetchSeq) return false; /* newer refresh won */
        S.loading = false;
        if (quiet && S.loaded) {
          renderChrome();
          return false;
        }
        if (!S.loaded) {
          /* Fall back to whatever settings the dashboard already loaded
             so the editor still opens; the banner explains the draft
             data is missing. The rest of the dashboard is unaffected. */
          var fallback = {};
          try { fallback = typeof settings !== "undefined" && isObj(settings) ? settings : {}; }
          catch (e) { fallback = {}; }
          applyServerData({ settings: fallback, contentDrafts: [] }, forcePages);
          S.loaded = false;
        }
        S.loadError = err.message || "Could not load Website Content.";
        renderAllPreservingFocus();
        return false;
      });
  }

  /* One page's version history, fetched only when expanded (F-04). */
  function loadVersions(pageKey, force) {
    var state = S.versionsState[pageKey] || "";
    if (!force && (state === "loading" || state === "loaded")) {
      return Promise.resolve(true);
    }
    var seq = (S.versionsSeq[pageKey] || 0) + 1;
    S.versionsSeq[pageKey] = seq;
    S.versionsPendingFor[pageKey] = draftBaseVersion(S.drafts[pageKey] || null);
    S.versionsState[pageKey] = "loading";
    renderMainPreservingFocus();
    return contentApi("GET", null,
      "/api/admin-data?resource=content-versions&page=" + encodeURIComponent(pageKey))
      .then(function (data) {
        if (seq !== S.versionsSeq[pageKey]) return false; /* stale */
        var rows = (Array.isArray(data.contentVersions) ? data.contentVersions : [])
          .filter(isObj);
        rows.sort(function (a, b) {
          return intOr(b.version_number != null ? b.version_number : b.version, 0) -
            intOr(a.version_number != null ? a.version_number : a.version, 0);
        });
        S.versions[pageKey] = rows;
        S.versionsState[pageKey] = "loaded";
        S.versionsFor[pageKey] = rows.length ? versionNumberOf(rows[0]) : 0;
        delete S.versionsPendingFor[pageKey];
        var page = orderedPages().filter(function (p) { return p.key === pageKey; })[0];
        /* History only sets the published reference when no draft
           base_version is known (F-05); the draft row wins. */
        if (page && rows.length &&
            draftBaseVersion(S.drafts[pageKey] || null) == null) {
          pageState(page).publishedVersion = versionNumberOf(rows[0]);
        }
        renderAllPreservingFocus();
        return true;
      }).catch(function () {
        if (seq !== S.versionsSeq[pageKey]) return false; /* stale */
        delete S.versionsPendingFor[pageKey];
        S.versionsState[pageKey] = "error";
        renderMainPreservingFocus();
        return false;
      });
  }

  /* ---------------- grouping ---------------- */
  function titleCase(s) {
    return s.replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  function groupName(page, field) {
    if (field.group || field.section || field.category) {
      return String(field.group || field.section || field.category);
    }
    if (isImageField(field)) return "Images";
    var key = field.key;
    if (/^cta_/.test(key)) return "Call to action";
    var m = /^(?:heading|lede)_(.+?)(?:_em)?$/.exec(key);
    if (m) return titleCase(m[1]) + " section";
    if (/^gate_/.test(key)) return "Welcome text";
    if (/^(brand|slogan)/.test(key)) return "Brand";
    if (/^(footer|copyright)/.test(key)) return "Footer text";
    if (/^hero_/.test(key)) return "Hero";
    return pageLabel(page) + " text";
  }
  function groupsFor(page) {
    var order = [], map = {};
    page.fields.forEach(function (f) {
      var name = groupName(page, f);
      if (!map[name]) { map[name] = []; order.push(name); }
      map[name].push(f);
    });
    order.sort(function (a, b) {
      if (a === "Images") return 1;
      if (b === "Images") return -1;
      return 0;
    });
    return order.map(function (name) { return { name: name, fields: map[name] }; });
  }

  /* ---------------- DOM scaffolding ---------------- */
  function wrap() { return document.getElementById("identityFields"); }

  function updatePanelHead() {
    var panel = document.getElementById("identityPanel");
    if (!panel) return;
    var h2 = panel.querySelector(".site-head h2");
    if (h2) h2.textContent = "Website Content";
    var desc = panel.querySelector(".site-head p");
    if (desc) {
      desc.textContent = "Edit the words and images visitors see, page by page. " +
        "Save a draft to keep work private, preview it, then publish when ready.";
    }
    var eyebrow = panel.querySelector(".site-eyebrow");
    if (eyebrow) eyebrow.textContent = "Website";
    var phase = panel.querySelector(".site-phase-label");
    if (phase) phase.textContent = "Draft, then publish · per page";
    var note = panel.querySelector(".site-global-note");
    if (note) {
      note.textContent = "";
      var b = el("b", null, "One page at a time. ");
      note.append(b, document.createTextNode(
        "Empty field = current text stays; Reset forces the default. " +
        "Nothing changes on the website until you publish."));
    }
    /* Stage 9 wraps long notes in a disclosure with a legacy label. */
    var noteSummary = panel.querySelector(".s9-note > summary");
    if (noteSummary && /one setting for the whole site/.test(noteSummary.textContent) &&
        panel.querySelector(".site-global-note")) {
      noteSummary.textContent = "About this page — draft, then publish";
    }
    panel.querySelectorAll("[data-site-go='identity']").forEach(function (b2) {
      b2.textContent = "Website Content";
    });
  }

  function ensureRoot() {
    var host = wrap();
    if (!host) return null;
    if (S.root && host.contains(S.root)) return S.root;
    host.textContent = "";
    /* Sentinel: stops pvSimplify (admin-inline) injecting its legacy
       identity toolbar into this editor. */
    var sentinel = el("div", "pv-idn-tools wc-sentinel");
    sentinel.hidden = true;
    sentinel.setAttribute("aria-hidden", "true");
    host.appendChild(sentinel);

    var root = el("div", "wc-root");
    var toolbar = el("div", "wc-toolbar");
    var searchWrap = el("div", "wc-search-wrap");
    var search = el("input", "wc-search");
    search.type = "search";
    search.placeholder = "Search all website text… e.g. slogan, works heading, favicon";
    search.setAttribute("aria-label", "Search all Website Content fields");
    search.autocomplete = "off";
    var results = el("div", "wc-search-results");
    results.hidden = true;
    results.setAttribute("role", "listbox");
    searchWrap.append(search, results);
    var statusPill = el("span", "wc-status-pill", "Loading…");
    statusPill.setAttribute("role", "status");
    toolbar.append(searchWrap, statusPill);

    var banner = el("div", "wc-banner");
    banner.hidden = true;
    banner.setAttribute("role", "alert");

    var layout = el("div", "wc-layout");
    var nav = el("nav", "wc-pages");
    nav.setAttribute("aria-label", "Website pages");
    var main = el("div", "wc-main");
    var previewWrap = el("aside", "wc-preview-wrap");
    previewWrap.setAttribute("aria-label", "Live preview");
    previewWrap.id = "wcLivePreview";
    var previewButton = btn("wc-btn wc-btn-soft", "Hide preview");
    previewButton.setAttribute("aria-controls", previewWrap.id);
    previewButton.setAttribute("aria-expanded", "true");
    previewButton.addEventListener("click", function () {
      previewWrap.hidden = !previewWrap.hidden;
      layout.classList.toggle("wc-editor-wide", previewWrap.hidden);
      previewButton.textContent = previewWrap.hidden ? "Show preview" : "Hide preview";
      previewButton.setAttribute("aria-expanded", String(!previewWrap.hidden));
    });
    toolbar.appendChild(previewButton);
    layout.append(nav, main, previewWrap);

    var savebar = el("div", "wc-savebar");
    var dirtyText = el("span", "wc-dirty", "No unsaved changes");
    dirtyText.setAttribute("role", "status");
    var discard = btn("wc-btn wc-btn-ghost", "Discard");
    var saveDraft = btn("wc-btn wc-btn-soft", "Save Draft");
    var publish = btn("wc-btn wc-btn-primary", "Publish");
    savebar.append(dirtyText, discard, saveDraft, publish);

    root.append(toolbar, banner, layout, savebar);
    host.appendChild(root);
    S.root = root;
    S.refs = {
      search: search, results: results, statusPill: statusPill,
      banner: banner, nav: nav, main: main, previewWrap: previewWrap,
      dirtyText: dirtyText, discard: discard, saveDraft: saveDraft, publish: publish
    };
    wireRoot();
    return root;
  }

  function wireRoot() {
    var r = S.refs;
    r.search.addEventListener("input", function () { renderSearch(r.search.value); });
    r.search.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { r.results.hidden = true; }
      if (e.key === "Enter") {
        var first = r.results.querySelector("[data-wc-jump]");
        if (first) { e.preventDefault(); first.click(); }
      }
    });
    document.addEventListener("click", function (e) {
      if (S.root && !S.root.contains(e.target)) r.results.hidden = true;
    });
    r.discard.addEventListener("click", discardChanges);
    r.saveDraft.addEventListener("click", function () { saveDraft(false); });
    r.publish.addEventListener("click", publishPage);
    /* Media picker / upload set the input value and dispatch input;
       one delegated listener keeps state, counters and preview in sync. */
    S.root.addEventListener("input", function (e) {
      var input = e.target.closest ? e.target.closest("[data-wc-input]") : null;
      if (!input) return;
      var st = selectedState();
      st.values[input.dataset.wcInput] = input.value;
      /* Typing a value replaces an explicit reset; clearing the box
         by hand only removes the customization (legacy/default
         applies again) — forcing the default is the Reset button. */
      if (input.value.trim()) delete st.resets[input.dataset.wcInput];
      syncFieldChrome(input);
      renderChrome();
      schedulePreview();
    });
    S.root.addEventListener("change", function (e) {
      var fileInput = e.target.closest ? e.target.closest("[data-wc-file]") : null;
      if (fileInput && fileInput.files && fileInput.files[0]) {
        handleUpload(fileInput.dataset.wcFile, fileInput.files[0]);
        fileInput.value = "";
      }
    });
  }

  /* ---------------- rendering ---------------- */
  /* Async completions re-render while the admin may still be typing
     (F-01): keep focus and caret in the field they are editing. */
  function captureFocus() {
    var active = document.activeElement;
    if (!active || !S.root || !S.root.contains(active) ||
        !active.dataset || !active.dataset.wcInput) return null;
    return {
      field: active.dataset.wcInput,
      start: typeof active.selectionStart === "number" ? active.selectionStart : null,
      end: typeof active.selectionEnd === "number" ? active.selectionEnd : null
    };
  }
  function restoreFocus(captured) {
    if (!captured || !S.refs.main) return;
    var input = S.refs.main.querySelector(
      "[data-wc-input='" + captured.field + "']");
    if (!input) return;
    input.focus({ preventScroll: true });
    if (captured.start != null && input.setSelectionRange) {
      try { input.setSelectionRange(captured.start, captured.end); } catch (e) {}
    }
  }
  function renderAllPreservingFocus() {
    var captured = captureFocus();
    renderAll();
    restoreFocus(captured);
  }
  function renderMainPreservingFocus() {
    var captured = captureFocus();
    renderMain();
    restoreFocus(captured);
  }
  function renderAll() {
    if (!ensureRoot()) return;
    updatePanelHead();
    renderNav();
    renderMain();
    renderPreview();
    renderChrome();
  }
  function renderChrome() {
    if (!S.root) return;
    var r = S.refs;
    var st = S.loaded || S.pages[S.selected] ? selectedState() : null;
    var dirty = st ? dirtyCount(st) : 0;
    var totalDirty = anyDirty();
    if (r.dirtyText) {
      r.dirtyText.textContent = S.busy
        ? (S.busy === "publish" ? "Publishing…" : S.busy === "restore" ? "Restoring…" :
           S.busy === "upload" ? "Uploading image…" : "Saving draft…")
        : dirty
          ? "Unsaved changes (" + dirty + ") on " + pageLabel(st.page) + " — not published yet"
          : totalDirty
            ? "Unsaved changes on another page — not published yet"
            : "No unsaved changes";
      r.dirtyText.classList.toggle("is-dirty", !!dirty || totalDirty);
    }
    var busy = !!S.busy || S.loading;
    if (r.discard) r.discard.disabled = busy || !dirty;
    if (r.saveDraft) {
      r.saveDraft.disabled = busy || !dirty;
      r.saveDraft.textContent = S.busy === "save" ? "Saving…" : "Save Draft";
    }
    if (r.publish) {
      r.publish.disabled = busy;
      r.publish.textContent = S.busy === "publish" ? "Publishing…" : "Publish";
    }
    if (r.statusPill) {
      r.statusPill.textContent = S.loading ? "Loading…"
        : !st ? "Website Content"
        : dirty ? "Unsaved changes"
        : statusLabel(st);
      r.statusPill.classList.toggle("is-dirty", !!dirty);
    }
    renderBanner();
    renderSideDot(totalDirty);
  }
  function renderSideDot(show) {
    var item = document.querySelector("#sidebar [data-shell-route='identity']");
    if (!item) return;
    var dot = item.querySelector(".wc-side-dot");
    if (show && !dot) {
      dot = el("span", "wc-side-dot");
      dot.title = "Unsaved Website Content changes";
      item.appendChild(dot);
    } else if (!show && dot) {
      dot.remove();
    }
  }
  function renderBanner() {
    var banner = S.refs.banner;
    if (!banner) return;
    banner.textContent = "";
    var notice = S.notice;
    if (S.loadError && !notice) {
      notice = { kind: "error", text: "Could not load drafts and version history: " +
        S.loadError + " You can still edit from the current website text, or retry.", retry: true };
    }
    if (!notice) { banner.hidden = true; return; }
    banner.hidden = false;
    banner.className = "wc-banner is-" + notice.kind;
    banner.appendChild(el("span", "wc-banner-text", notice.text));
    if (notice.kind === "conflict") {
      var reload = btn("wc-btn wc-btn-soft", "Reload latest version");
      reload.addEventListener("click", function () {
        var pageKey = notice.page || S.selected;
        if (dirtyCount(pageState(orderedPages().filter(function (p) {
          return p.key === pageKey;
        })[0])) > 0 &&
          !window.confirm("Reloading replaces your unsaved changes on this page with the latest saved version. Continue?")) {
          return;
        }
        var force = {};
        force[pageKey] = true;
        S.notice = null;
        fetchData(force).then(function (ok) {
          if (ok) setNotice("ok", "Latest version loaded. Your conflicting changes were replaced.");
        });
      });
      banner.appendChild(reload);
    }
    if (notice.retry) {
      var retry = btn("wc-btn wc-btn-soft", "Retry");
      retry.addEventListener("click", function () { S.notice = null; fetchData(); });
      banner.appendChild(retry);
    }
    var close = btn("wc-btn wc-btn-ghost wc-banner-close", "Dismiss");
    close.addEventListener("click", function () { S.notice = null; S.loadError = ""; renderChrome(); });
    banner.appendChild(close);
  }
  function setNotice(kind, text, page) {
    S.notice = text ? { kind: kind, text: text, page: page || S.selected } : null;
    renderChrome();
  }

  function renderNav() {
    var nav = S.refs.nav;
    if (!nav) return;
    nav.textContent = "";
    nav.appendChild(el("p", "wc-pages-cap", "Pages"));
    orderedPages().forEach(function (page) {
      var st = pageState(page);
      var dirty = dirtyCount(st);
      var item = btn("wc-page" + (page.key === S.selected ? " is-active" : ""));
      item.setAttribute("aria-current", page.key === S.selected ? "page" : "false");
      var top = el("span", "wc-page-top");
      top.appendChild(el("span", "wc-page-label", pageLabel(page)));
      if (dirty) {
        var dot = el("span", "wc-dot");
        dot.title = dirty + " unsaved change" + (dirty === 1 ? "" : "s");
        top.appendChild(dot);
      }
      item.appendChild(top);
      var status = publicationStatus(st);
      var meta = dirty ? dirty + " unsaved"
        : status === "published"
          ? "Published" + (st.publishedVersion ? " · v" + st.publishedVersion : "")
        : status === "draft" ? "Draft saved"
        : page.fields.length + " fields";
      item.appendChild(el("small", "wc-page-meta", meta));
      item.addEventListener("click", function () { selectPage(page.key); });
      nav.appendChild(item);
    });
  }
  function selectPage(pageKey, focusFieldKey) {
    S.selected = pageKey;
    renderNav();
    renderMain();
    renderPreview();
    renderChrome();
    if (focusFieldKey) focusField(focusFieldKey);
  }
  function focusField(fieldKey) {
    var card = S.refs.main.querySelector("[data-wc-field='" + fieldKey + "']");
    if (!card) return;
    var group = card.closest("details");
    if (group) group.open = true;
    card.classList.add("is-highlight");
    setTimeout(function () { card.classList.remove("is-highlight"); }, 1800);
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    var input = card.querySelector("[data-wc-input]");
    if (input) input.focus({ preventScroll: true });
  }

  function sourceLine(st) {
    var status = publicationStatus(st);
    if (status === "published") {
      return "This page is published" +
        (st.publishedVersion ? " (Version " + st.publishedVersion + ")" : "") +
        " and the draft matches it. Edits become a draft when you save.";
    }
    if (st.source === "draft") {
      return "Editing a saved draft" +
        (st.baseVersion ? " based on published Version " + st.baseVersion : "") +
        ". It differs from the published page — Publish to update the website.";
    }
    if (st.source === "published") {
      return "Showing the published text" +
        (st.publishedVersion ? " (Version " + st.publishedVersion + ")" : "") +
        ". Edits become a draft when you save.";
    }
    if (st.source === "legacy") {
      return "Showing the current website text. Save a draft, then publish to move this page to Website Content.";
    }
    return "Showing the default text. Type to replace it; leave a field empty to keep the current text, or Reset to force the default.";
  }

  function renderMain() {
    var main = S.refs.main;
    if (!main) return;
    var st = selectedState();
    var page = st.page;
    /* Rebuilds (upload, reset, restore) keep the groups the owner
       had open on this page instead of snapping back to the first. */
    var openGroups = null;
    if (main.dataset.wcPage === page.key) {
      openGroups = {};
      main.querySelectorAll(".wc-group[open] .wc-group-title").forEach(function (t) {
        openGroups[t.textContent] = true;
      });
    }
    main.dataset.wcPage = page.key;
    main.textContent = "";
    if (S.loading && !S.loaded) {
      main.appendChild(el("div", "wc-loading", "Loading Website Content…"));
      return;
    }
    var head = el("div", "wc-pagehead");
    var headText = el("div", "wc-pagehead-text");
    headText.appendChild(el("h3", null, pageLabel(page)));
    headText.appendChild(el("p", "wc-page-desc", page.desc || PAGE_DESC[page.key] || ""));
    headText.appendChild(el("p", "wc-source", sourceLine(st)));
    head.appendChild(headText);
    main.appendChild(head);

    groupsFor(page).forEach(function (group, gi) {
      var details = el("details", "wc-group");
      if (openGroups ? openGroups[group.name] : gi === 0) details.open = true;
      var summary = el("summary", "wc-group-head");
      var titleWrap = el("span", "wc-group-title-wrap");
      titleWrap.appendChild(el("span", "wc-group-title", group.name));
      var custom = group.fields.filter(function (f) {
        return fieldKind(st, f) !== "default";
      }).length;
      titleWrap.appendChild(el("small", "wc-group-meta",
        custom ? custom + " customized · " + group.fields.length + " fields"
               : "All default · " + group.fields.length + " fields"));
      summary.appendChild(titleWrap);
      var resetSection = btn("wc-btn wc-btn-ghost wc-reset-section", "Reset section");
      resetSection.disabled = group.fields.every(function (f) {
        return fieldKind(st, f) === "reset" || fieldKind(st, f) === "default";
      });
      resetSection.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!window.confirm("Reset every field in “" + group.name +
          "” back to its default, replacing any older saved text? " +
          "This only changes your draft until you publish.")) return;
        group.fields.forEach(function (f) {
          st.values[f.key] = "";
          /* Explicit reset only where something could resurface;
             a never-customized default field stays absent. */
          if (legacyValue(f.key) || (st.saved[f.key] || "").trim()) {
            st.resets[f.key] = true;
          } else {
            delete st.resets[f.key];
          }
        });
        renderMain();
        renderPreview();
        renderNav();
        renderChrome();
        setNotice("ok", group.name + " reset to defaults in your draft. Save Draft to keep it.");
      });
      summary.appendChild(resetSection);
      details.appendChild(summary);
      var grid = el("div", "wc-fields");
      group.fields.forEach(function (field) { grid.appendChild(fieldCard(st, field)); });
      details.appendChild(grid);
      main.appendChild(details);
    });

    main.appendChild(historyBlock(st, openGroups));
  }

  function fieldCard(st, field) {
    var page = st.page;
    var value = st.values[field.key] || "";
    var card = el("div", "wc-field" + (isImageField(field) ? " is-image" : ""));
    card.dataset.wcField = field.key;
    var inputId = "wc-" + page.key + "-" + field.key.replace(/[^a-z0-9_-]/gi, "-");

    var labelRow = el("div", "wc-label-row");
    var label = el("label", "wc-label", field.label || field.key);
    label.htmlFor = inputId;
    labelRow.appendChild(label);
    var kind = fieldKind(st, field);
    var badges = el("span", "wc-badges");
    badges.appendChild(el("span", "wc-badge" + (kind === "custom" ? " is-custom" : ""),
      kind === "custom" ? "Custom"
        : kind === "reset" ? "Reset to default"
        : kind === "legacy" ? "Current website text"
        : "Default"));
    if (value.trim() !== (st.saved[field.key] || "").trim() ||
        !!st.resets[field.key] !== !!st.savedResets[field.key]) {
      badges.appendChild(el("span", "wc-badge is-changed", "Changed"));
    }
    labelRow.appendChild(badges);
    var reset = btn("wc-btn wc-btn-ghost wc-reset-field", "Reset");
    reset.disabled = kind === "reset" || kind === "default";
    reset.title = "Force the default, replacing any older saved text";
    reset.addEventListener("click", function () {
      if (!window.confirm("Reset “" + (field.label || field.key) +
        "” to its default, replacing any older saved text? " +
        "This only changes your draft until you publish.")) return;
      st.values[field.key] = "";
      st.resets[field.key] = true;
      renderMain();
      renderPreview();
      renderNav();
      renderChrome();
      focusField(field.key);
    });
    labelRow.appendChild(reset);
    card.appendChild(labelRow);

    if (field.where) {
      card.appendChild(el("p", "wc-where", "Where it shows: " + field.where));
    }
    if (field.hint) card.appendChild(el("p", "wc-hint", field.hint));

    if (isImageField(field)) {
      card.appendChild(imageControls(st, field, inputId));
    } else {
      var input;
      if (field.type === "textarea" || (field.max && field.max >= 140)) {
        input = el("textarea", "wc-input");
        input.rows = 3;
      } else if (Array.isArray(field.options) && field.options.length) {
        input = el("select", "wc-input");
        var emptyOpt = el("option", null, "Default: " + (field.default || ""));
        emptyOpt.value = "";
        input.appendChild(emptyOpt);
        field.options.forEach(function (opt) {
          var o = el("option", null, String(opt));
          o.value = String(opt);
          input.appendChild(o);
        });
      } else {
        input = el("input", "wc-input");
        input.type = field.type === "url" ? "url"
          : field.type === "email" ? "email" : "text";
      }
      input.id = inputId;
      input.dataset.wcInput = field.key;
      if (field.max) input.maxLength = field.max;
      /* Placeholder shows what an empty field resolves to: the
         current website text, or the default after a reset. */
      input.placeholder = effectiveValue(st, field);
      input.value = value;
      input.setAttribute("aria-label", field.label || field.key);
      card.appendChild(input);
    }

    var foot = el("div", "wc-field-foot");
    foot.appendChild(el("span", "wc-default",
      kind === "reset"
        ? "Reset: default will be used" + (field.default ? ": " + field.default : "")
        : legacyValue(field.key)
          ? "Empty = current website text stays. Reset forces the default" +
            (field.default ? ": " + field.default : "")
          : field.default
            ? "Empty = default: " + field.default
            : "Empty = nothing shown"));
    if (field.max && !isImageField(field)) {
      var counter = el("span", "wc-counter", value.length + " / " + field.max);
      counter.dataset.wcCounter = field.key;
      if (value.length > field.max) counter.classList.add("is-over");
      else if (value.length >= field.max * 0.9) counter.classList.add("is-near");
      foot.appendChild(counter);
    }
    card.appendChild(foot);
    var error = el("p", "wc-field-error");
    error.hidden = true;
    error.setAttribute("role", "alert");
    card.appendChild(error);
    return card;
  }

  function safeImageSrc(value, fallback) {
    var v = (value || "").trim() || (fallback || "");
    if (/^https:\/\//i.test(v) || /^\//.test(v) || /^assets\//.test(v) ||
        /^[\w.-]+\.(webp|png|jpe?g|avif|svg)$/i.test(v)) return v;
    return "";
  }
  function imageControls(st, field, inputId) {
    var value = st.values[field.key] || "";
    var kind = fieldKind(st, field);
    var box = el("div", "wc-image");
    var previewBox = el("div", "wc-image-preview");
    var src = safeImageSrc(effectiveValue(st, field), field.default);
    if (src) {
      var img = el("img", "wc-image-img");
      img.alt = "";
      img.src = src;
      img.addEventListener("error", function () {
        previewBox.textContent = "";
        previewBox.appendChild(el("span", "wc-image-none", "Preview unavailable"));
      });
      previewBox.appendChild(img);
    } else {
      previewBox.appendChild(el("span", "wc-image-none", "Preview unavailable"));
    }
    previewBox.appendChild(el("span", "wc-badge wc-image-badge" + (kind === "custom" ? " is-custom" : ""),
      kind === "custom" ? "Custom"
        : kind === "reset" ? "Reset to default"
        : kind === "legacy" ? "Current website image"
        : "Default"));
    box.appendChild(previewBox);

    var controls = el("div", "wc-image-controls");
    var url = el("input", "wc-input");
    url.id = inputId;
    url.type = "url";
    url.dataset.wcInput = field.key;
    url.maxLength = field.max || 1000;
    url.placeholder = "https://… (empty = " +
      (kind === "legacy" ? "current website image stays" : "default " + (field.default || "")) + ")";
    url.value = value;
    url.setAttribute("aria-label", (field.label || field.key) + " image URL");
    controls.appendChild(url);

    var actions = el("div", "wc-image-actions");
    var uploadLabel = el("label", "wc-btn wc-btn-soft wc-upload", "Upload image");
    var file = el("input", "wc-file");
    file.type = "file";
    file.accept = Array.isArray(field.accept) && field.accept.length
      ? field.accept.join(",") : "image/png,image/webp,image/jpeg,image/avif";
    file.dataset.wcFile = field.key;
    file.hidden = true;
    uploadLabel.appendChild(file);
    actions.appendChild(uploadLabel);
    var pick = btn("wc-btn wc-btn-ghost", "Pick from Media");
    pick.dataset.mediaPickFor = inputId;
    pick.dataset.mediaPickType = "image";
    actions.appendChild(pick);
    controls.appendChild(actions);
    controls.appendChild(el("p", "wc-hint",
      "Upload or paste an HTTPS image URL. The previous file is kept in Storage."));
    box.appendChild(controls);
    return box;
  }

  function syncFieldChrome(input) {
    var st = selectedState();
    var field = st.page.fields.filter(function (f) {
      return f.key === input.dataset.wcInput;
    })[0];
    if (!field) return;
    var card = input.closest("[data-wc-field]");
    if (!card) return;
    var counter = card.querySelector("[data-wc-counter]");
    if (counter && field.max) {
      counter.textContent = input.value.length + " / " + field.max;
      counter.classList.toggle("is-over", input.value.length > field.max);
      counter.classList.toggle("is-near",
        input.value.length <= field.max && input.value.length >= field.max * 0.9);
    }
    var kind = fieldKind(st, field);
    var badge = card.querySelector(".wc-badges .wc-badge");
    if (badge) {
      badge.textContent = kind === "custom" ? "Custom"
        : kind === "reset" ? "Reset to default"
        : kind === "legacy" ? "Current website text"
        : "Default";
      badge.classList.toggle("is-custom", kind === "custom");
    }
    var reset = card.querySelector(".wc-reset-field");
    if (reset) reset.disabled = kind === "reset" || kind === "default";
    if (isImageField(field)) {
      var previewBox = card.querySelector(".wc-image-preview");
      if (previewBox) {
        var src = safeImageSrc(effectiveValue(st, field), field.default);
        previewBox.textContent = "";
        if (src) {
          var img = el("img", "wc-image-img");
          img.alt = "";
          img.src = src;
          previewBox.appendChild(img);
        } else {
          previewBox.appendChild(el("span", "wc-image-none", "Preview unavailable"));
        }
        previewBox.appendChild(el("span",
          "wc-badge wc-image-badge" + (kind === "custom" ? " is-custom" : ""),
          kind === "custom" ? "Custom"
            : kind === "reset" ? "Reset to default"
            : kind === "legacy" ? "Current website image"
            : "Default"));
      }
    }
    renderNav();
  }

  function historyBlock(st, openGroups) {
    var details = el("details", "wc-group wc-history");
    if (openGroups && openGroups["Version history"]) details.open = true;
    S.historyOpen[st.page.key] = !!details.open;
    /* Lazy (F-04): history is fetched only when first expanded. */
    details.addEventListener("toggle", function () {
      S.historyOpen[st.page.key] = !!details.open;
      if (details.open) loadVersions(st.page.key);
    });
    var summary = el("summary", "wc-group-head");
    var titleWrap = el("span", "wc-group-title-wrap");
    titleWrap.appendChild(el("span", "wc-group-title", "Version history"));
    var versions = S.versions[st.page.key] || [];
    var versionsState = S.versionsState[st.page.key] || "";
    titleWrap.appendChild(el("small", "wc-group-meta",
      versionsState === "loaded"
        ? versions.length
          ? versions.length + " published version" + (versions.length === 1 ? "" : "s")
          : "Nothing published yet"
        : st.publishedVersion
          ? "Published · Version " + st.publishedVersion
          : "Expand to load"));
    summary.appendChild(titleWrap);
    details.appendChild(summary);
    var body = el("div", "wc-history-body");
    if (versionsState === "loading" || (details.open && versionsState === "")) {
      body.appendChild(el("p", "wc-hint", "Loading version history…"));
    } else if (versionsState === "error") {
      body.appendChild(el("p", "wc-hint",
        "Could not load version history. The editor and the rest of " +
        "the dashboard are unaffected."));
      var retryHistory = btn("wc-btn wc-btn-soft", "Retry");
      retryHistory.addEventListener("click", function () {
        S.versionsState[st.page.key] = "";
        loadVersions(st.page.key);
      });
      body.appendChild(retryHistory);
    } else if (versionsState !== "loaded") {
      body.appendChild(el("p", "wc-hint",
        "Version history loads when you expand this section."));
    } else if (!versions.length) {
      body.appendChild(el("p", "wc-hint",
        "No published versions yet. The first publish creates Version 1; " +
        "older versions can be restored into a draft from here."));
    }
    versions.forEach(function (row) {
      var num = intOr(row.version_number != null ? row.version_number : row.version, 0);
      var item = el("div", "wc-version");
      var text = el("div", "wc-version-text");
      var when = row.published_at || row.publishedAt || row.created_at || "";
      var dateText = "";
      if (when) {
        var d = new Date(when);
        if (!isNaN(d)) {
          dateText = d.toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" }) +
            " · " + d.toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" });
        }
      }
      var customCount = isObj(row.content)
        ? Object.keys(row.content).filter(function (k) {
          return row.content[k] === null || str(row.content[k]).trim();
        }).length
        : 0;
      text.appendChild(el("b", null, "Version " + num + (num === st.publishedVersion ? " · published" : "")));
      text.appendChild(el("small", null,
        [dateText, row.published_by ? "by " + row.published_by : "",
         customCount + " changed field" + (customCount === 1 ? "" : "s")]
          .filter(Boolean).join(" · ")));
      item.appendChild(text);
      var restore = btn("wc-btn wc-btn-ghost", "Restore");
      restore.disabled = !!S.busy || num === st.publishedVersion;
      if (num === st.publishedVersion) restore.title = "This version is already published";
      restore.addEventListener("click", function () { restoreVersion(st, row); });
      item.appendChild(restore);
      body.appendChild(item);
    });
    details.appendChild(body);
    return details;
  }

  /* ---------------- search ---------------- */
  function renderSearch(query) {
    var results = S.refs.results;
    var q = (query || "").trim().toLowerCase();
    results.textContent = "";
    if (!q) { results.hidden = true; return; }
    var hits = [];
    var tokens = q.split(/\s+/).filter(Boolean);
    orderedPages().forEach(function (page) {
      page.fields.forEach(function (field) {
        var hay = [pageLabel(page), field.label, field.where, field.hint, field.group,
          field.default, field.key.replace(/_/g, " ")].join(" ").toLowerCase();
        if (tokens.every(function (token) { return hay.indexOf(token) !== -1; }))
          hits.push({ page: page, field: field });
      });
    });
    results.hidden = false;
    if (!hits.length) {
      results.appendChild(el("p", "wc-search-empty", "No field matches that search."));
      return;
    }
    hits.slice(0, 25).forEach(function (hit) {
      var item = btn("wc-search-item");
      item.dataset.wcJump = hit.field.key;
      item.setAttribute("role", "option");
      item.appendChild(el("b", null, hit.field.label || hit.field.key));
      item.appendChild(el("small", null,
        pageLabel(hit.page) + (hit.field.group ? " · " + hit.field.group : "") + (hit.field.where ? " · " + hit.field.where : "")));
      item.addEventListener("click", function () {
        results.hidden = true;
        S.refs.search.value = "";
        selectPage(hit.page.key, hit.field.key);
      });
      results.appendChild(item);
    });
    if (hits.length > 25) {
      results.appendChild(el("p", "wc-search-empty",
        "Showing 25 of " + hits.length + " matches — keep typing to narrow it down."));
    }
  }

  /* ---------------- preview ---------------- */
  var previewQueued = false;
  function schedulePreview() {
    if (previewQueued) return;
    previewQueued = true;
    requestAnimationFrame(function () {
      previewQueued = false;
      renderPreview();
    });
  }
  function effective(st, field) {
    return effectiveValue(st, field);
  }
  function renderPreview() {
    var wrapEl = S.refs.previewWrap;
    if (!wrapEl) return;
    var st = selectedState();
    var page = st.page;
    wrapEl.textContent = "";

    var head = el("div", "wc-preview-head");
    head.appendChild(el("span", "wc-preview-cap", "Live preview"));
    var toggle = el("div", "wc-preview-toggle");
    [["desktop", "Desktop"], ["mobile", "Mobile"]].forEach(function (pair) {
      var b = btn("wc-toggle-btn" + (S.previewMode === pair[0] ? " is-active" : ""), pair[1]);
      b.setAttribute("aria-pressed", String(S.previewMode === pair[0]));
      b.addEventListener("click", function () {
        S.previewMode = pair[0];
        renderPreview();
      });
      toggle.appendChild(b);
    });
    head.appendChild(toggle);
    wrapEl.appendChild(head);
    wrapEl.appendChild(el("p", "wc-preview-note",
      "Representative " + pageLabel(page) + " preview with your draft text. " +
      "Nothing here is published until you publish."));

    var frame = el("div", "wc-frame is-" + S.previewMode);
    var chrome = el("div", "wc-frame-chrome");
    chrome.append(el("span", "wc-frame-dot"), el("span", "wc-frame-dot"),
      el("span", "wc-frame-dot"), el("span", "wc-frame-url", "perivellestudio.com"));
    frame.appendChild(chrome);
    frame.appendChild(previewBody(st));
    wrapEl.appendChild(frame);
  }
  function previewBody(st) {
    var page = st.page;
    var body = el("div", "wc-pv");
    var byKey = {};
    page.fields.forEach(function (f) { byKey[f.key] = f; });
    var used = {};
    function take(key) {
      if (!byKey[key] || used[key]) return null;
      used[key] = true;
      return effective(st, byKey[key]);
    }
    function takeField(field) {
      if (used[field.key]) return null;
      used[field.key] = true;
      return effective(st, field);
    }

    /* Top bar: brand + slogan + brand icon, from this page when it
       owns them, otherwise the studio name as a neutral stand-in. */
    var nav = el("div", "wc-pv-nav");
    var brandIcon = byKey.brand_icon_url ? take("brand_icon_url") : "";
    if (brandIcon && safeImageSrc(brandIcon, "")) {
      var icon = el("img", "wc-pv-brand-icon");
      icon.alt = "";
      icon.src = safeImageSrc(brandIcon, "");
      nav.appendChild(icon);
    }
    var brandText = el("div", "wc-pv-brand");
    brandText.appendChild(el("b", null, take("brand_name") || "PERIVELLE"));
    var slogan = take("slogan");
    if (slogan) brandText.appendChild(el("small", null, slogan));
    nav.appendChild(brandText);
    nav.appendChild(el("span", "wc-pv-nav-links", "Works · Services · Studio"));
    body.appendChild(nav);

    var hero = el("div", "wc-pv-hero");
    var kicker = take("gate_kick") || take("cta_kicker");
    if (kicker) hero.appendChild(el("p", "wc-pv-kicker", kicker));
    /* Heading + pink accent pairs, in registry order. */
    var headings = page.fields.filter(function (f) {
      return /^heading_/.test(f.key) && !/_em$/.test(f.key);
    });
    var ctaHeading = byKey.cta_heading && !used.cta_heading ? byKey.cta_heading : null;
    var mainHeading = headings[0] || ctaHeading;
    if (mainHeading) {
      var h = el("p", "wc-pv-heading");
      h.appendChild(document.createTextNode(takeField(mainHeading) + " "));
      var emField = byKey[mainHeading.key + "_em"];
      if (emField) {
        var em = el("em", null, takeField(emField));
        h.appendChild(em);
      }
      hero.appendChild(h);
    } else if (page.key === "general" || page.key === "footer") {
      hero.appendChild(el("p", "wc-pv-heading", pageLabel(page)));
    }
    var ledeField = page.fields.filter(function (f) {
      return /^(lede_|gate_sub|hero_tagline|cta_sub|footer_tagline)/.test(f.key) && !used[f.key];
    })[0];
    if (ledeField) hero.appendChild(el("p", "wc-pv-lede", takeField(ledeField)));
    var heroImageField = page.fields.filter(function (f) {
      return isImageField(f) && !used[f.key] &&
        !/favicon|apple_touch/.test(f.key);
    })[0];
    if (heroImageField) {
      var src = safeImageSrc(takeField(heroImageField), heroImageField.default);
      if (src) {
        var img = el("img", "wc-pv-image");
        img.alt = "";
        img.src = src;
        hero.appendChild(img);
      }
    }
    var buttonText = take("cta_button");
    if (buttonText) hero.appendChild(el("span", "wc-pv-button", buttonText));
    body.appendChild(hero);

    /* Everything else on the page, in order, so edits are visible. */
    var restAll = page.fields.filter(function (f) { return !used[f.key]; });
    var rest = restAll.slice().sort(function (a, b) {
      var ac = (st.values[a.key] || st.resets[a.key]) ? 0 : 1;
      var bc = (st.values[b.key] || st.resets[b.key]) ? 0 : 1;
      return ac - bc;
    });
    if (rest.length) {
      var list = el("div", "wc-pv-rest");
      rest.forEach(function (field) {
        var row = el("div", "wc-pv-row");
        row.appendChild(el("small", "wc-pv-row-label", field.label || field.key));
        if (isImageField(field)) {
          var src2 = safeImageSrc(effective(st, field), field.default);
          if (src2) {
            var img2 = el("img", "wc-pv-thumb");
            img2.alt = "";
            img2.src = src2;
            row.appendChild(img2);
          } else {
            row.appendChild(el("span", "wc-pv-row-text", "Image preview unavailable"));
          }
        } else if (/_em$/.test(field.key)) {
          row.appendChild(el("em", "wc-pv-row-em", effective(st, field)));
        } else {
          row.appendChild(el("span", "wc-pv-row-text", effective(st, field)));
        }
        list.appendChild(row);
      });
      body.appendChild(list);
    }

    var foot = el("div", "wc-pv-foot");
    var copyright = take("copyright_name");
    foot.appendChild(el("span", null,
      "© " + new Date().getFullYear() + " " + (copyright || "Perivelle Studio")));
    body.appendChild(foot);
    return body;
  }

  /* ---------------- actions ---------------- */
  function validatedContent(st) {
    var content = contentFrom(st.page, st.values, st.resets);
    var reg = registry();
    if (reg && typeof reg.validateContent === "function") {
      var checked = reg.validateContent(st.page.key, content);
      if (checked && checked.ok === false) {
        throw new Error(checked.message || "Some fields need fixing before saving.");
      }
      if (checked && checked.ok === true && isObj(checked.value)) return checked.value;
    }
    return content;
  }
  /* F-01: a request works from the snapshot taken when it started.
     When it completes, the saved baseline becomes that snapshot's
     result, but any field edited while the request was in flight
     keeps its newer value as an unsaved change. Returns how many
     fields carry such newer edits. */
  function applyRequestResult(st, startValues, startResets, savedContent) {
    var savedValues = snapshotFrom(st.page, savedContent);
    var savedResets = resetsFrom(st.page, savedContent);
    var newer = 0;
    st.page.fields.forEach(function (f) {
      var editedDuring =
        (st.values[f.key] || "") !== (startValues[f.key] || "") ||
        !!st.resets[f.key] !== !!startResets[f.key];
      if (editedDuring) {
        newer++;
      } else {
        st.values[f.key] = savedValues[f.key];
        if (savedResets[f.key]) st.resets[f.key] = true;
        else delete st.resets[f.key];
      }
    });
    st.saved = savedValues;
    st.savedResets = savedResets;
    return newer;
  }
  function snapshotState(st) {
    return {
      values: Object.assign({}, st.values),
      resets: Object.assign({}, st.resets)
    };
  }

  function saveDraft(thenPublish) {
    var st = selectedState();
    if (S.busy) return Promise.resolve(false);
    var content;
    try {
      content = validatedContent(st);
    } catch (err) {
      setNotice("error", err.message);
      toast(err.message, "error");
      return Promise.resolve(false);
    }
    var start = snapshotState(st);
    S.busy = "save";
    renderChrome();
    return contentApi("PATCH", {
      kind: "content-save-draft",
      page: st.page.key,
      content: content,
      expectedDraftVersion: st.draftVersion || 0
    }).then(function (res) {
      st.draftVersion = intOr(res.draftVersion, st.draftVersion);
      if (!st.baseVersion) st.baseVersion = st.publishedVersion || 0;
      st.source = "draft";
      var newer = applyRequestResult(st, start.values, start.resets, content);
      S.busy = "";
      renderAllPreservingFocus();
      if (!thenPublish) {
        setNotice("ok", "Draft saved for " + pageLabel(st.page) +
          ". It is not published yet — Publish when ready." +
          (newer ? " Changes typed while saving are still unsaved." : ""));
        toast("Draft saved. Not published yet.");
      }
      return true;
    }).catch(function (err) {
      S.busy = "";
      renderChrome();
      if (isConflict(err)) {
        setNotice("conflict",
          "This page changed since you loaded it, so your draft was not saved. " +
          "Reload the latest version, then re-apply your changes.", st.page.key);
      } else {
        setNotice("error", "Could not save the draft: " + err.message +
          " Your changes are still here.");
      }
      toast(err.message, "error");
      return false;
    });
  }

  function publishPage() {
    var st = selectedState();
    if (S.busy) return;
    var needsSave = dirtyCount(st) > 0 || !st.draftVersion;
    var start = needsSave ? saveDraft(true) : Promise.resolve(true);
    start.then(function (saved) {
      if (!saved) return;
      if (!st.draftVersion) {
        setNotice("error", "Save a draft first, then publish.");
        return;
      }
      /* Publish works from the saved draft snapshot; edits typed
         during the save/publish requests stay unsaved (F-01) and
         are not claimed as published. */
      var expectedDraftVersion = st.draftVersion;
      var publishedContent = contentFrom(st.page, st.saved, st.savedResets);
      S.busy = "publish";
      renderChrome();
      contentApi("PATCH", {
        kind: "content-publish",
        page: st.page.key,
        expectedDraftVersion: expectedDraftVersion,
        expectedBaseVersion: st.baseVersion || 0
      }).then(function (res) {
        var version = intOr(res.versionNumber != null ? res.versionNumber : res.version, 0);
        /* The publish RPC increments draft_version by exactly one
           and moves base_version to the new version, so local state
           syncs deterministically even if the refresh below fails
           (F-03). A server-sent draftVersion still wins. */
        st.draftVersion = res.draftVersion != null
          ? intOr(res.draftVersion, expectedDraftVersion + 1)
          : expectedDraftVersion + 1;
        if (version) {
          st.publishedVersion = version;
          st.baseVersion = version;
        }
        st.source = "draft";
        if (S.drafts[st.page.key]) {
          S.drafts[st.page.key].base_version = st.baseVersion;
          S.drafts[st.page.key].draft_version = st.draftVersion;
          S.drafts[st.page.key].content = publishedContent;
        }
        st.published = publishedContent;
        S.settings["content_" + st.page.key] = publishedContent;
        /* History is stale by one version; reload it if open (F-05). */
        invalidateVersions(st.page.key);
        S.busy = "";
        renderAllPreservingFocus();
        setNotice("ok", pageLabel(st.page) + " published" +
          (version ? " as Version " + version : "") +
          ". Visitors may keep seeing the previous text for about a " +
          "minute while the cache refreshes." +
          (dirtyCount(st) > 0
            ? " Changes typed while publishing are still unsaved."
            : ""));
        toast("Published. Cache may take about a minute to refresh.");
        /* Best-effort resync; failure keeps the synced local state
           and the notice above (quiet refresh, F-03). */
        fetchData(null, { quiet: true });
      }).catch(function (err) {
        S.busy = "";
        renderChrome();
        if (isConflict(err)) {
          setNotice("conflict",
            "This page changed since you loaded it, so nothing was published. " +
            "Reload the latest version and try again.", st.page.key);
        } else {
          setNotice("error", "Could not publish: " + err.message +
            " Your draft is saved and unchanged.");
        }
        toast(err.message, "error");
      });
    });
  }

  function discardChanges() {
    var st = selectedState();
    if (!dirtyCount(st) || S.busy) return;
    if (!window.confirm("Discard unsaved changes on " + pageLabel(st.page) +
      "? Saved drafts and the published page are not affected.")) return;
    st.values = Object.assign({}, st.saved);
    st.resets = Object.assign({}, st.savedResets);
    renderMain();
    renderPreview();
    renderNav();
    renderChrome();
    setNotice("ok", "Unsaved changes on " + pageLabel(st.page) + " discarded.");
  }

  function restoreVersion(st, row) {
    if (S.busy) return;
    var num = intOr(row.version_number != null ? row.version_number : row.version, 0);
    var dirty = dirtyCount(st);
    if (!window.confirm("Restore Version " + num + " into your " + pageLabel(st.page) +
      " draft?" + (dirty ? " Your unsaved changes on this page will be replaced." : "") +
      " The published page does not change until you publish.")) return;
    var start = snapshotState(st);
    S.busy = "restore";
    renderChrome();
    contentApi("PATCH", {
      kind: "content-restore",
      page: st.page.key,
      versionNumber: num,
      expectedDraftVersion: st.draftVersion || 0
    }).then(function (res) {
      st.draftVersion = intOr(res.draftVersion, st.draftVersion);
      st.source = "draft";
      var content = isObj(res.content) ? res.content : row.content;
      /* Unsaved edits from before the confirm are replaced as
         agreed; edits typed during the request are kept (F-01). */
      var newer = applyRequestResult(st, start.values, start.resets,
        isObj(content) ? content : {});
      S.busy = "";
      renderAllPreservingFocus();
      setNotice("ok", "Version " + num + " restored into your " + pageLabel(st.page) +
        " draft. Review it, then Publish to update the website." +
        (newer ? " Changes typed while restoring are still unsaved." : ""));
      toast("Version " + num + " restored into draft. Not published yet.");
    }).catch(function (err) {
      S.busy = "";
      renderChrome();
      if (isConflict(err)) {
        setNotice("conflict",
          "This page changed since you loaded it, so the restore did not happen. " +
          "Reload the latest version and try again.", st.page.key);
      } else {
        setNotice("error", "Could not restore Version " + num + ": " + err.message);
      }
      toast(err.message, "error");
    });
  }

  function handleUpload(fieldKey, file) {
    var st = selectedState();
    var field = st.page.fields.filter(function (f) { return f.key === fieldKey; })[0];
    if (!field || S.busy) return;
    if ((st.values[fieldKey] || "").trim() &&
        !window.confirm("Replace the current image? The previous file is kept in Storage.")) {
      return;
    }
    var startValue = st.values[fieldKey] || "";
    var startReset = !!st.resets[fieldKey];
    S.busy = "upload";
    renderChrome();
    var validate = typeof window.validateIdentityImage === "function"
      ? Promise.resolve().then(function () {
          return window.validateIdentityImage(file, fieldKey);
        }).catch(function (err) {
          /* Legacy validator only knows the old identity slots; for
             registry-only slots fall back to the field's own spec. */
          if (/unknown image slot/i.test(err.message || "")) return genericImageCheck(field, file);
          throw err;
        })
      : Promise.resolve().then(function () { return genericImageCheck(field, file); });
    validate.then(function () {
      if (typeof window.uploadAdminImage !== "function") {
        throw new Error("Image upload is unavailable. Reload the admin dashboard, or paste an image URL.");
      }
      return window.uploadAdminImage(file, "identity", fieldKey);
    }).then(function (url) {
      /* F-01: a URL typed while the upload ran is newer than the
         upload; keep it and say the uploaded file was not applied. */
      var editedDuring = (st.values[fieldKey] || "") !== startValue ||
        !!st.resets[fieldKey] !== startReset;
      S.busy = "";
      if (editedDuring) {
        renderMainPreservingFocus();
        renderPreview();
        renderNav();
        renderChrome();
        setNotice("ok", "Image uploaded, but you edited " +
          (field.label || fieldKey) + " while it uploaded, so your " +
          "newer edit was kept and the uploaded image was not applied.");
        toast("Upload finished; your newer edit was kept.");
        return;
      }
      st.values[fieldKey] = url;
      delete st.resets[fieldKey];
      renderMainPreservingFocus();
      renderPreview();
      renderNav();
      renderChrome();
      setNotice("ok", "Image uploaded for " + (field.label || fieldKey) +
        ". Save Draft or Publish to keep it — it is not published yet.");
      toast("Image uploaded. Save Draft or Publish to keep it.");
    }).catch(function (err) {
      S.busy = "";
      renderChrome();
      setNotice("error", "Upload failed — nothing was changed. " + (err.message || ""));
      toast(err.message || "Upload failed.", "error");
    });
  }
  function genericImageCheck(field, file) {
    var accept = Array.isArray(field.accept) && field.accept.length
      ? field.accept : ["image/jpeg", "image/png", "image/webp", "image/avif"];
    if (accept.indexOf(file.type) === -1) {
      throw new Error("That format is not allowed here. " + (field.hint || ""));
    }
    var maxBytes = field.maxBytes || 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new Error("Image too large. " + (field.hint || ""));
    }
  }

  /* ---------------- takeover ---------------- */
  /* Lazy (F-04): dashboard load calls renderIdentity() for every
     page, but Website Content data is fetched only when its panel
     is actually shown (or explicitly opened via gotoIdentity). */
  var forceNextRender = false;
  function panelVisible() {
    var panel = document.getElementById("identityPanel");
    if (panel && !panel.classList.contains("hidden")) return true;
    return (location.hash || "").replace("#", "").toLowerCase() === "identity";
  }
  function renderWebsiteContent() {
    if (!registry() || !wrap()) {
      if (originalRenderIdentity) originalRenderIdentity();
      return;
    }
    try {
      if (!S.selected) S.selected = orderedPages()[0].key;
      ensureRoot();
      updatePanelHead();
      var visible = forceNextRender || panelVisible();
      forceNextRender = false;
      if (!visible) {
        /* Not opened yet: render the shell from defaults so the
           panel is never blank, but fetch nothing. */
        if (!S.loaded && !S.loading) renderAll();
        return;
      }
      if (!S.loaded && !S.loading) {
        renderAll();
        fetchData();
      } else if (S.loaded && !S.loading && !S.busy && !anyDirty() &&
                 Date.now() - S.lastFetchAt > 2000) {
        /* Dashboard reload with no local edits: pick up fresh
           drafts. Dirty work is never clobbered. */
        renderAll();
        fetchData();
      } else {
        renderAll();
      }
    } catch (err) {
      if (window.console) console.warn("Website Content editor failed, falling back", err);
      S.root = null;
      if (originalRenderIdentity) originalRenderIdentity();
    }
  }
  /* Opening the panel via nav/hash triggers the lazy load. */
  window.addEventListener("hashchange", function () {
    if (panelVisible()) renderWebsiteContent();
  });
  if (typeof MutationObserver === "function") {
    var panelEl = document.getElementById("identityPanel");
    if (panelEl) {
      new MutationObserver(function () {
        if (panelVisible() && !S.loaded && !S.loading) renderWebsiteContent();
      }).observe(panelEl, { attributes: true, attributeFilter: ["class"] });
    }
  }

  window.renderIdentity = renderWebsiteContent;
  window.PVWebsiteContent = {
    render: renderWebsiteContent,
    refresh: function () { return fetchData(); },
    selectPage: selectPage,
    _state: S
  };
  /* Ctrl K / overview jumps target legacy identity keys; route them
     to the registry page that now owns the field. */
  window.gotoIdentity = function (key) {
    var reg = registry();
    if (!reg) {
      if (originalGotoIdentity) originalGotoIdentity(key);
      return;
    }
    if (typeof window.gotoPage === "function") window.gotoPage("identity");
    else if (location.hash !== "#identity") location.hash = "identity";
    var found = typeof reg.findField === "function" ? reg.findField(key) : null;
    setTimeout(function () {
      forceNextRender = true;
      renderWebsiteContent();
      if (found) selectPage(found.page.key, found.field.key);
    }, 80);
  };

  window.addEventListener("beforeunload", function (e) {
    if (anyDirty() || S.busy) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
})();
