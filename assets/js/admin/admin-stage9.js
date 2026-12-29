/* Gate 4 Stage 9 — UX/a11y fixes only. No API, no routing, no observer
   (Stage 2-8 already run MutationObservers on body subtree; this file
   adds none). Three delegated listeners total: click (document
   capture), keydown (window capture — must see a modal before the
   surface's own capture-phase Escape handler closes it, e.g. the CMS
   editor), focusout. Plus two one-shot wrapNotes timers.
   1. Progressive disclosure: long explanatory notes move into a native
      <details> with a specific summary label (text stays in DOM, one
      tap/keypress away). Notes already inside a <details> are skipped.
   2. Focus handling that never fights the surface that owns it:
      - Tab trap only for the TOPMOST modal, and only where the surface
        has no working trap of its own (commission drawer wrap/outside
        pull-in, CMS editor mobile sheet). Confirm-over-drawer, Stage 8
        dialog, cmd palette and media picker already trap; Stage 9
        recognises them as topmost and stays out of their way.
      - Escape/click restore is conditional: Stage 9 restores focus
        only for a close it actually observed (drawer, CMS editor), or
        as a BODY-only fallback when a surface's own restore landed
        nowhere (cmd palette, media picker). Escape with nothing open
        never moves focus; Ctrl+K -> Esc returns via closeCmd() to the
        field the user came from.
   3. Validation messages get linked (aria-describedby + aria-invalid)
      only when the error demonstrably belongs to that field. */
(function () {
  "use strict";

  /* ---------- 1. progressive disclosure ---------- */
  var NOTE_SPECS = [
    { sel: "#ordersPanel .cm4-head p:not(.cm4-cap)", min: 140,
      label: "About this page — queues, Needs action & archived requests" },
    { sel: ".cms-mode-note", min: 140,
      label: "Publishing workflow — published Terms & form versions are immutable" },
    { sel: ".site-global-note", min: 100,
      label: "About this page — one setting for the whole site" },
    { sel: "#audioPanel .panel-content > p, #audioPanel > p", min: 140,
      label: "About this page — how the shuffle pool works" },
    { sel: "#freebiesPanel .panel-content > p, #freebiesPanel > p", min: 140,
      label: "About this page — publishing freebies" },
    /* Media honest-scope note: the inline enhancer already wraps it in
       details.pv-more ("What is listed here?"); the inside-details skip
       below keeps that single disclosure instead of nesting a second. */
    { sel: "#mediaPanel .media-scope", min: 140,
      label: "What is listed here?" }
  ];

  function wrapNotes() {
    NOTE_SPECS.forEach(function (spec) {
      document.querySelectorAll(spec.sel).forEach(function (el) {
        if (el.dataset.s9Wrapped) return;
        if (el.closest("details")) return; /* never double-wrap */
        if ((el.textContent || "").trim().length < spec.min) return;
        if (el.querySelector("button,a,input,select,textarea")) return;
        el.dataset.s9Wrapped = "1";
        var d = document.createElement("details");
        d.className = "s9-note";
        var s = document.createElement("summary");
        s.textContent = spec.label;
        var body = document.createElement("div");
        body.className = "s9-note-body";
        el.parentNode.insertBefore(d, el);
        body.appendChild(el);
        d.appendChild(s);
        d.appendChild(body);
      });
    });
  }

  /* ---------- 2. focus: topmost modal, conditional restore ---------- */
  /* Stack order, topmost first. "ownTrap" surfaces already trap Tab and
     restore focus themselves; Stage 9 must not steal from them. */
  var MODALS = [
    { kind: "confirm", sel: "#commConfirmRoot:not([hidden]) .cm4-modal", ownTrap: true },
    { kind: "s8dialog", sel: ".s8-dialog-root .s8-dialog", ownTrap: true },
    { kind: "media", sel: "#mediaOverlay:not([hidden]) .media-box", ownTrap: true },
    { kind: "cmd", sel: "#cmdOverlay:not([hidden]) .cmd-box", ownTrap: true },
    { kind: "menu", sel: "#commMenu:not([hidden])", ownTrap: true },
    { kind: "account", sel: "#accountMenu:not([hidden])", ownTrap: true },
    { kind: "drawer", sel: "#commDrawerRoot:not([hidden]) .cm4-drawer", ownTrap: false },
    { kind: "cmsEditor", sel: "#cmsEditor:not(.hidden)", ownTrap: false }
  ];

  function topModal() {
    for (var i = 0; i < MODALS.length; i++) {
      var el = document.querySelector(MODALS[i].sel);
      if (el && el.getClientRects().length) {
        return { kind: MODALS[i].kind, el: el, ownTrap: MODALS[i].ownTrap };
      }
    }
    return null;
  }
  function modalKindOpen(kind) {
    for (var i = 0; i < MODALS.length; i++) {
      if (MODALS[i].kind !== kind) continue;
      var el = document.querySelector(MODALS[i].sel);
      return !!(el && el.getClientRects().length);
    }
    return false;
  }

  function focusables(root) {
    return Array.prototype.slice.call(root.querySelectorAll(
      'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),' +
      'textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])'
    )).filter(function (el) { return el.getClientRects().length; });
  }
  function visible(el) {
    return !!(el && document.contains(el) && el.getClientRects().length);
  }

  /* Recorded openers. Each is captured at open-click time and cleared
     after its restore, so a stale opener can never yank focus later. */
  var drawerOpener = null; /* {id, kind:"row"|"button", el} */
  var cmsOpener = null;    /* element */
  var cmdOrigin = null;    /* element focused before Ctrl+K / cmdOpen */
  var mediaOpener = null;  /* [data-media-pick-for] button */

  function currentDrawerId() {
    var d = document.querySelector("#commDrawerRoot .cm4-drawer");
    if (!d) return null;
    var del = d.querySelector("[data-comm-delete],[data-comm-archive]");
    if (del) return del.dataset.commDelete || del.dataset.commArchive;
    var m = /Commission detail\s+(\S+)/.exec(d.getAttribute("aria-label") || "");
    return m ? m[1] : null;
  }

  function restoreDrawerFocus(opener) {
    var id = opener && opener.id;
    /* 1. The exact opener, if it is still on screen (e.g. board card,
       client-name button). Inbox rows are hidden after the route
       change, table rows are re-rendered — those fall through. */
    if (opener && opener.kind === "button" && visible(opener.el)) {
      opener.el.focus({ preventScroll: true }); return;
    }
    if (id) {
      var row = document.querySelector(
        '#orders tr.order-row[data-id="' + CSS.escape(id) + '"]');
      if (visible(row)) {
        if (!row.hasAttribute("tabindex")) row.setAttribute("tabindex", "-1");
        row.focus({ preventScroll: true }); return;
      }
      var btn = document.querySelector(
        '[data-comm-open="' + CSS.escape(id) + '"]');
      if (visible(btn)) { btn.focus({ preventScroll: true }); return; }
    }
    if (opener && visible(opener.el)) {
      if (!opener.el.hasAttribute("tabindex") &&
          !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(opener.el.tagName)) {
        opener.el.setAttribute("tabindex", "-1");
      }
      opener.el.focus({ preventScroll: true }); return;
    }
    /* Row left the queue (archived/deleted/filtered): land on the
       queue search, never BODY or a heading. */
    var search = document.getElementById("searchOrders");
    if (visible(search)) { search.focus({ preventScroll: true }); return; }
    var tab = document.querySelector('#commQueue [aria-selected="true"]');
    if (visible(tab)) tab.focus({ preventScroll: true });
  }

  /* A drawer close Stage 9 observed. The drawer may stay open behind a
     discard/archive/delete confirm, or close after an async PATCH, so
     poll briefly (bounded) instead of guessing one timeout. Cancelling
     the confirm clears the pending restore — focus stays in the drawer
     via the confirm's own return-focus. */
  var pendingDrawer = null; /* {opener, timer, deadline} */
  function armDrawerRestore() {
    var opener = drawerOpener || { id: currentDrawerId(), kind: "row", el: null };
    if (!opener.id) opener = { id: currentDrawerId(), kind: opener.kind, el: opener.el };
    cancelDrawerRestore();
    pendingDrawer = { opener: opener, deadline: Date.now() + 20000, timer: null };
    var check = function () {
      if (!pendingDrawer) return;
      if (!modalKindOpen("drawer") && !modalKindOpen("confirm")) {
        var op = pendingDrawer.opener;
        pendingDrawer = null; drawerOpener = null;
        restoreDrawerFocus(op);
        return;
      }
      if (Date.now() > pendingDrawer.deadline) { pendingDrawer = null; return; }
      pendingDrawer.timer = setTimeout(check, 60);
    };
    pendingDrawer.timer = setTimeout(check, 60);
  }
  function cancelDrawerRestore() {
    if (pendingDrawer && pendingDrawer.timer) clearTimeout(pendingDrawer.timer);
    pendingDrawer = null;
  }
  /* Confirm cancelled (Cancel / Esc / scrim) while drawer underneath:
     if the drawer is still open shortly after, the close was aborted. */
  var confirmReturnEl = null; /* archive/delete button that opened it */
  function confirmCancelled() {
    setTimeout(function () {
      if (!modalKindOpen("drawer") || modalKindOpen("confirm")) return;
      cancelDrawerRestore();
      /* The action lock disables drawer controls before the confirm
         captures its return-focus, so that restore can land on BODY.
         If focus is not back inside the drawer, put it on the button
         that opened the confirm (re-enabled by now). */
      var drawer = document.querySelector("#commDrawerRoot .cm4-drawer");
      if (drawer && !drawer.contains(document.activeElement)) {
        var target = (visible(confirmReturnEl) && !confirmReturnEl.disabled)
          ? confirmReturnEl
          : drawer.querySelector("[data-comm-drawer-close]");
        if (target) target.focus({ preventScroll: true });
      }
      confirmReturnEl = null;
    }, 150);
  }

  var pendingCms = null;
  function armCmsRestore() {
    var opener = cmsOpener;
    if (pendingCms) clearTimeout(pendingCms);
    pendingCms = setTimeout(function () {
      pendingCms = null;
      if (modalKindOpen("cmsEditor")) return; /* leave cancelled */
      cmsOpener = null;
      if (visible(opener)) { opener.focus({ preventScroll: true }); return; }
      var add = document.getElementById("cmsAddRecord");
      var search = document.getElementById("cmsSearch");
      if (visible(add)) add.focus({ preventScroll: true });
      else if (visible(search)) search.focus({ preventScroll: true });
    }, 120);
  }

  /* Restore for a cmd/media close Stage 9 observed (Escape, overlay
     click, Close button — not a pick/command, which focuses its own
     target). Their own return-focus is the element focused at open
     time, which is wrong when the opener click never focused it
     (Safari mouse click); the recorded origin/opener is exact. Runs
     after their handler, and only if no other modal has opened. */
  function restoreTo(el) {
    if (!el) return;
    setTimeout(function () {
      if (topModal()) return;
      if (visible(el)) el.focus({ preventScroll: true });
    }, 90);
  }

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t.closest) return;

    /* --- record openers (capture: before the open handlers run) --- */
    var inbox = t.closest("[data-ov-order]");
    var commOpen = t.closest("[data-comm-open]");
    var commNext = t.closest("[data-comm-next]");
    var row = t.closest("#orders tr.order-row");
    if (inbox) {
      drawerOpener = { id: inbox.dataset.ovOrder, kind: "row", el: inbox };
    } else if (commOpen) {
      drawerOpener = { id: commOpen.dataset.commOpen, kind: "button", el: commOpen };
    } else if (commNext) {
      drawerOpener = { id: commNext.dataset.commNext, kind: "row", el: commNext };
    } else if (row && !t.closest("button,a,select,input,textarea")) {
      drawerOpener = { id: row.dataset.id, kind: "row", el: row };
    }
    if (t.closest("#cmdOpen")) cmdOrigin = document.getElementById("cmdOpen");
    var cmdItem = t.closest("[data-cmd-item]");
    if (cmdItem && cmdOrigin) {
      /* Palette command may open the drawer: restore to where the user
         was before Ctrl+K, not to the hidden palette input. */
      drawerOpener = { id: null, kind: "button", el: cmdOrigin };
    }
    var mediaBtn = t.closest("[data-media-pick-for]");
    if (mediaBtn) mediaOpener = mediaBtn;
    var cmsEdit = t.closest("[data-cms-edit],#cmsAddRecord");
    if (cmsEdit) cmsOpener = cmsEdit;

    /* --- observed closes --- */
    if (t.closest("[data-comm-drawer-close],[data-comm-drawer-scrim]")) {
      armDrawerRestore();
    }
    var dangerBtn = t.closest(
      "#commDrawerRoot [data-comm-archive],#commDrawerRoot [data-comm-delete]");
    if (dangerBtn) { confirmReturnEl = dangerBtn; armDrawerRestore(); }
    var confirmBtn = t.closest("[data-comm-confirm]");
    if (confirmBtn && modalKindOpen("drawer")) {
      if (confirmBtn.dataset.commConfirm === "ok") armDrawerRestore();
      else confirmCancelled();
    }
    if (t.closest("[data-comm-confirm-scrim]") && modalKindOpen("drawer")) {
      confirmCancelled();
    }
    if (t.closest("#cmsCancelEdit,#cmsCancelEditBottom,#cmsEditorScrim")) {
      armCmsRestore();
    }
    if (t.closest("#mediaPickerClose") || t.id === "mediaOverlay") {
      var mo = mediaOpener; mediaOpener = null; restoreTo(mo);
    }
    if (t.closest("[data-media-pick]")) mediaOpener = null; /* pick focuses field */
    if (t.id === "cmdOverlay") {
      var co = cmdOrigin; cmdOrigin = null; restoreTo(co);
    }
  }, true);

  window.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      if (!modalKindOpen("cmd")) cmdOrigin = document.activeElement;
      return;
    }
    if (e.key === "Escape") {
      var top = topModal();
      if (!top) return; /* nothing open: never move focus */
      if (top.kind === "drawer") armDrawerRestore();
      else if (top.kind === "cmsEditor") armCmsRestore();
      else if (top.kind === "confirm") confirmCancelled();
      else if (top.kind === "cmd") {
        var co = cmdOrigin; cmdOrigin = null; restoreTo(co);
      } else if (top.kind === "media") {
        var mo = mediaOpener; mediaOpener = null; restoreTo(mo);
      }
      /* s8dialog / menu / account: their own handlers restore. */
      return;
    }
    if (e.key !== "Tab") return;
    var modal = topModal();
    if (!modal || modal.ownTrap) return; /* topmost surface traps itself */
    /* CMS editor is a side pane on desktop (non-modal): only trap when
       it covers the viewport (mobile sheet). */
    if (modal.kind === "cmsEditor" && window.innerWidth > 900) return;
    var items = focusables(modal.el);
    if (!items.length) return;
    var first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    } else if (!modal.el.contains(document.activeElement)) {
      e.preventDefault(); (e.shiftKey ? last : first).focus();
    }
  }, true);

  /* ---------- 3. validation linking, own-field only ---------- */
  function ownError(field) {
    var sel = ".cm4-error,.cms-editor-error,[role='alert']";
    /* Explicit link: drawer errors carry data-comm-error="<field>". */
    if (field.dataset && field.dataset.field) {
      var named = document.querySelector(
        '[data-comm-error="' + CSS.escape(field.dataset.field) + '"]');
      if (named) return named;
    }
    /* Error in the following siblings, before any other field. */
    var sib = field.nextElementSibling;
    while (sib) {
      if (sib.matches("input,select,textarea")) break;
      if (sib.matches(sel)) return sib;
      var inner = sib.querySelector && sib.querySelector(sel);
      if (inner && !sib.querySelector("input,select,textarea")) return inner;
      sib = sib.nextElementSibling;
    }
    /* Single-field wrapper (the real drawer/cms layout): the error in
       it can only belong to this field. Multi-field wrappers without
       a sibling/named error are left alone — no misattribution. */
    var wrap = field.closest(".cm4-field,label,div");
    if (wrap) {
      var fields = wrap.querySelectorAll("input,select,textarea");
      if (fields.length === 1 && fields[0] === field) {
        return wrap.querySelector(sel);
      }
    }
    return null;
  }

  document.addEventListener("focusout", function (e) {
    var field = e.target;
    if (!field.matches || !field.matches("input,select,textarea")) return;
    var err = ownError(field);
    var showing = !!(err && !err.hidden && err.textContent.trim());
    if (showing) {
      if (!err.id) err.id = "s9-err-" + Math.random().toString(36).slice(2, 8);
      field.setAttribute("aria-invalid", "true");
      field.dataset.s9Invalid = "1";
      var described = (field.getAttribute("aria-describedby") || "")
        .split(/\s+/).filter(Boolean);
      /* Drop ids we added earlier that no longer resolve. */
      described = described.filter(function (id) {
        return id === err.id || document.getElementById(id);
      });
      if (described.indexOf(err.id) < 0) described.push(err.id);
      field.setAttribute("aria-describedby", described.join(" "));
      field.dataset.s9ErrId = err.id;
    } else if (field.dataset.s9Invalid) {
      /* We set it, the error is gone: clean up our own attributes
         (leave app-set aria-invalid/describedby untouched). */
      delete field.dataset.s9Invalid;
      if (field.checkValidity && field.checkValidity()) {
        field.removeAttribute("aria-invalid");
      }
      if (field.dataset.s9ErrId) {
        var kept = (field.getAttribute("aria-describedby") || "")
          .split(/\s+/).filter(function (id) {
            return id && id !== field.dataset.s9ErrId;
          });
        if (kept.length) field.setAttribute("aria-describedby", kept.join(" "));
        else field.removeAttribute("aria-describedby");
        delete field.dataset.s9ErrId;
      }
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wrapNotes);
  } else { wrapNotes(); }
  /* Panels render after data load; re-run once shortly after, no observer. */
  setTimeout(wrapNotes, 1200);
})();
