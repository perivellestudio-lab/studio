/* Gate 4 Stage 7 — Availability, Site Identity, Studio Links (Concept D).
   Layer over the existing admin-inline.js contracts only:
   - Settings save: PATCH /api/admin-data {kind:"setting",key,value} via the
     existing saveSetting() (commission_status / site_identity /
     studio_links payloads and keys unchanged, no migration).
   - Uploads: existing uploadAdminImage(file,"identity",slot) signed route;
     media picker: existing openMediaPicker via [data-media-pick-for].
   - No backend/API/DB/auth/storage-policy/public-site change. Nothing here
     auto-saves, auto-decrements slots, auto-changes status, or deletes an
     old file: replaced files are kept in Storage.
   - Legacy/custom batch, slots and link values are shown as-is and only
     change when the owner explicitly picks/types a replacement.
   - F-084 Most edited: counts of identity fields actually changed and
     saved in this browser (localStorage), recorded from Stage 7 on.
     No seeded, random or server statistics; honest empty state. */
(function () {
  "use strict";
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => [...(r || document).querySelectorAll(s)];
  const escHtml = typeof esc === "function" ? esc : (v) => String(v == null ? "" : v)
    .replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const setAttr = (el, name, value) => { if (el && el.getAttribute(name) !== value) el.setAttribute(name, value); };
  const MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  const saving = { status: false, identity: false, links: false };

  function lockPanel(panel, locked, snapshot) {
    if (!panel) return;
    qa("button,input,select,textarea", panel).forEach((el) => {
      if (locked) {
        if (!snapshot.has(el)) snapshot.set(el, el.disabled);
        el.disabled = true;
      } else if (snapshot.has(el)) el.disabled = snapshot.get(el);
    });
    if (!locked) snapshot.clear();
  }
  function saveErrorEl(bar, id) {
    let el = q("#" + id);
    if (!el && bar) {
      el = document.createElement("span");
      el.id = id; el.className = "s7-error"; el.setAttribute("role", "alert"); el.hidden = true;
      bar.prepend(el);
    }
    return el;
  }
  function fieldMsg(input, kind) {
    const cell = input.closest(".custom-link-row") || input.parentElement;
    if (!cell) return null;
    let el = q(":scope > .s7-field-" + kind, cell);
    if (!el) {
      el = document.createElement("p");
      el.className = "s7-field-" + kind; el.hidden = true;
      if (kind === "error") el.setAttribute("role", "alert");
      cell.appendChild(el);
    }
    return el;
  }
  function setFieldMsg(input, kind, text) {
    const el = fieldMsg(input, kind);
    if (!el) return;
    if (el.hidden === !!text) el.hidden = !text;
    if (text) setText(el, text);
    if (kind === "error") {
      if (text) setAttr(input, "aria-invalid", "true");
      else if (input.hasAttribute("aria-invalid")) input.removeAttribute("aria-invalid");
    }
  }
  async function copyText(text, label) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else {
        const ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        document.execCommand("copy"); ta.remove();
      }
      showToast((label || "Link") + " copied.");
      return true;
    } catch (e) {
      showToast("Copy failed — select the value and copy it manually.", "error");
      return false;
    }
  }

  /* ================= Availability ================= */
  const STATUS_META = {
    "Open": { desc: "Accepting new commissions", icon: '<path d="m4.5 12.5 5 5 10-11"/>' },
    "Limited slots": { desc: "Only a few places left", icon: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/>' },
    "Waitlist": { desc: "Join the queue for later", icon: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>' },
    "Closed": { desc: "Not accepting commissions", icon: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 8.5 7 7M15.5 8.5l-7 7"/>' },
  };
  const statusIcon = (status) => {
    const meta = STATUS_META[status];
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      (meta ? meta.icon : '<circle cx="12" cy="12" r="8.5"/>') + "</svg>";
  };
  function parseBatch(text) {
    const t = String(text || "").trim();
    if (!t) return { month: "", year: "", canonical: true, legacy: false };
    let m = new RegExp("^(" + MONTHS.join("|") + ")\\s+(\\d{4})\\s+batch$", "i").exec(t);
    if (m) {
      const month = MONTHS.find((x) => x.toLowerCase() === m[1].toLowerCase());
      return { month, year: m[2], canonical: t === month + " " + m[2] + " batch", legacy: false };
    }
    m = new RegExp("^(" + MONTHS.join("|") + ")\\s+batch$", "i").exec(t);
    if (m) {
      const month = MONTHS.find((x) => x.toLowerCase() === m[1].toLowerCase());
      return { month, year: "", canonical: false, legacy: false };
    }
    return { month: "", year: "", canonical: false, legacy: true };
  }
  const canonicalBatch = (month, year) => month + " " + year + " batch";
  function parseSlots(text) {
    const t = String(text || "").trim();
    if (!t) return { num: null, canonical: true, legacy: false };
    const m = /^(\d{1,2})(?:\s+slots?\s+available)?$/i.exec(t);
    if (m) {
      const num = Number(m[1]);
      return { num, canonical: t === canonicalSlots(num), legacy: false };
    }
    return { num: null, canonical: false, legacy: true };
  }
  const canonicalSlots = (n) => (n === 1 ? "1 slot available" : n + " slots available");
  let lastBatchText = null, lastSlotsText = null, slotsError = "";

  function buildAvailability() {
    const panel = q("#commissionStatusPanel");
    if (!panel || panel.dataset.s7Ready) return;
    const select = q("#commissionAvailability", panel);
    const batch = q("#commissionBatch", panel);
    const slots = q("#commissionSlots", panel);
    if (!select || !batch || !slots) return;
    panel.dataset.s7Ready = "1";
    const grid = q(".settings-grid", panel);
    if (grid) grid.classList.add("s7-avail-grid");

    /* Status: segmented radio group over the existing <select> (kept as
       the saved-value field existing code reads; options come from it). */
    const statusCell = select.parentElement;
    statusCell.classList.add("s7-avail-status-cell");
    const statusLabel = q('label[for="commissionAvailability"]', statusCell);
    if (statusLabel) { statusLabel.removeAttribute("for"); statusLabel.className = "s7-avail-legend"; statusLabel.id = "s7StatusLegend"; }
    const group = document.createElement("div");
    group.className = "s7-status-group"; group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-labelledby", "s7StatusLegend");
    [...select.options].forEach((opt) => {
      const meta = STATUS_META[opt.value] || { desc: "" };
      const b = document.createElement("button");
      b.type = "button"; b.className = "s7-status-btn"; b.dataset.s7Status = opt.value;
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false");
      b.innerHTML = '<span class="s7-ico">' + statusIcon(opt.value) + "</span><span>" +
        escHtml(opt.value) + (meta.desc ? "<small>" + escHtml(meta.desc) + "</small>" : "") + "</span>";
      b.addEventListener("click", () => setStatus(opt.value, true));
      group.appendChild(b);
    });
    select.before(group);
    select.style.display = "none";
    select.setAttribute("aria-hidden", "true");
    select.tabIndex = -1;
    group.addEventListener("keydown", (e) => {
      const btns = qa(".s7-status-btn", group);
      const i = btns.indexOf(document.activeElement);
      if (i < 0) return;
      let next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = btns[(i + 1) % btns.length];
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = btns[(i - 1 + btns.length) % btns.length];
      if (next) { e.preventDefault(); setStatus(next.dataset.s7Status, true); next.focus(); }
    });

    /* Batch: month + year pickers; original text input kept under
       "Custom batch text" so a legacy value is never silently replaced. */
    const batchCell = batch.parentElement;
    const batchLabel = q('label[for="commissionBatch"]', batchCell);
    if (batchLabel) { batchLabel.htmlFor = "s7BatchMonth"; setText(batchLabel, "Batch month & year"); }
    const batchRow = document.createElement("div");
    batchRow.className = "s7-batch-row";
    const nowYear = new Date().getFullYear();
    let years = "";
    for (let y = nowYear - 1; y <= nowYear + 3; y++) years += '<option value="' + y + '">' + y + "</option>";
    batchRow.innerHTML =
      '<select id="s7BatchMonth" aria-label="Batch month"><option value="">Month…</option>' +
      MONTHS.map((m) => '<option value="' + m + '">' + m + "</option>").join("") + "</select>" +
      '<select id="s7BatchYear" aria-label="Batch year"><option value="">Year…</option>' + years + "</select>";
    batch.before(batchRow);
    const batchLegacy = document.createElement("p");
    batchLegacy.className = "s7-legacy"; batchLegacy.id = "s7BatchLegacy"; batchLegacy.hidden = true;
    batchRow.after(batchLegacy);
    const batchDetails = document.createElement("details");
    batchDetails.className = "s7-custom-text";
    batchDetails.innerHTML = '<summary>Custom batch text</summary>' +
      '<label for="commissionBatch">Batch text shown on Home</label>';
    batchLegacy.after(batchDetails);
    batchDetails.appendChild(batch);
    const batchNote = document.createElement("p");
    batchNote.className = "s7-note";
    batchNote.textContent = "Pick a month and year, or write custom text. Nothing changes until you save.";
    batchDetails.after(batchNote);
    q("#s7BatchMonth", panel).addEventListener("change", applyBatchPick);
    q("#s7BatchYear", panel).addEventListener("change", applyBatchPick);

    /* Slots: numeric stepper 0–99; original text input kept under
       "Custom slots text". No auto-decrement, no status side-effect. */
    const slotsCell = slots.parentElement;
    const slotsLabel = q('label[for="commissionSlots"]', slotsCell);
    if (slotsLabel) { slotsLabel.htmlFor = "s7SlotsNum"; setText(slotsLabel, "Available slots"); }
    const stepper = document.createElement("div");
    stepper.className = "s7-stepper";
    stepper.innerHTML =
      '<button type="button" class="s7-step-btn" id="s7SlotsMinus" aria-label="One fewer slot">−</button>' +
      '<input class="s7-slots-num" id="s7SlotsNum" type="number" min="0" max="99" step="1" inputmode="numeric" ' +
      'aria-label="Available slots, 0 to 99" placeholder="—">' +
      '<button type="button" class="s7-step-btn" id="s7SlotsPlus" aria-label="One more slot">+</button>';
    slots.before(stepper);
    const slotsLegacy = document.createElement("p");
    slotsLegacy.className = "s7-legacy"; slotsLegacy.id = "s7SlotsLegacy"; slotsLegacy.hidden = true;
    stepper.after(slotsLegacy);
    const slotsShown = document.createElement("p");
    slotsShown.className = "s7-note"; slotsShown.id = "s7SlotsShown";
    slotsLegacy.after(slotsShown);
    const slotsDetails = document.createElement("details");
    slotsDetails.className = "s7-custom-text";
    slotsDetails.innerHTML = '<summary>Custom slots text</summary>' +
      '<label for="commissionSlots">Slots text shown on Home</label>';
    slotsShown.after(slotsDetails);
    slotsDetails.appendChild(slots);
    q("#s7SlotsMinus", panel).addEventListener("click", () => stepSlots(-1));
    q("#s7SlotsPlus", panel).addEventListener("click", () => stepSlots(1));
    q("#s7SlotsNum", panel).addEventListener("input", applySlotsNumber);

    /* Preview: icon + Saved vs Unsaved state + currently-live line. */
    const cap = q(".status-preview-cap", panel);
    if (cap && !q("#s7PreviewState", cap)) {
      const badge = document.createElement("span");
      badge.className = "s7-preview-state"; badge.id = "s7PreviewState"; badge.setAttribute("role", "status");
      cap.appendChild(badge);
    }
    const pvLine = q(".pv-line", panel);
    if (pvLine && !q(".s7-pv-ico", pvLine)) {
      const ico = document.createElement("span");
      ico.className = "s7-pv-ico"; ico.setAttribute("aria-hidden", "true");
      const dot = q(".pv-dot", pvLine);
      if (dot) dot.replaceWith(ico); else pvLine.prepend(ico);
    }
    const wrap = q(".status-preview-wrap", panel);
    if (wrap && !q("#s7SavedLine", panel)) {
      const line = document.createElement("p");
      line.className = "s7-saved-line"; line.id = "s7SavedLine";
      wrap.after(line);
    }
    const saveRow = q(".save-row", panel);
    if (saveRow) saveRow.classList.add("s7-sticky");
    panel.addEventListener("input", () => syncAvailability());
    panel.addEventListener("change", () => syncAvailability());
    lastBatchText = null; lastSlotsText = null;
    syncAvailability();
  }
  function setStatus(value, fire) {
    const select = q("#commissionAvailability");
    if (!select || select.value === value) { syncAvailability(); return; }
    select.value = value;
    if (fire) {
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    syncAvailability();
  }
  function confirmReplaceLegacy(kind, current, next) {
    return window.confirm("Replace the current custom " + kind + " text \"" + current +
      "\" with \"" + next + "\"? Nothing is live until you save; you can retype the custom text " +
      "under Custom " + kind + " text before saving.");
  }
  function applyBatchPick() {
    const month = q("#s7BatchMonth").value, year = q("#s7BatchYear").value;
    const batch = q("#commissionBatch");
    if (!month || !year) { syncAvailability(); return; }
    const next = canonicalBatch(month, year);
    const cur = batch.value.trim();
    if (cur && cur !== next && parseBatch(cur).legacy && !confirmReplaceLegacy("batch", cur, next)) {
      lastBatchText = null; syncAvailability(); return;
    }
    batch.value = next;
    batch.dispatchEvent(new Event("input", { bubbles: true }));
    batch.dispatchEvent(new Event("change", { bubbles: true }));
    syncAvailability();
  }
  function writeSlotsNumber(n) {
    const slots = q("#commissionSlots");
    const next = canonicalSlots(n);
    const cur = slots.value.trim();
    if (cur && cur !== next && parseSlots(cur).legacy && !confirmReplaceLegacy("slots", cur, next)) return false;
    slots.value = next;
    slots.dispatchEvent(new Event("input", { bubbles: true }));
    slots.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  function stepSlots(delta) {
    const num = q("#s7SlotsNum");
    const parsed = parseSlots(q("#commissionSlots").value);
    let base = num.value === "" ? parsed.num : Number(num.value);
    if (base == null || !Number.isFinite(base)) base = delta > 0 ? 0 : 1;
    const next = Math.min(99, Math.max(0, base + delta));
    slotsError = "";
    if (writeSlotsNumber(next)) num.value = String(next);
    syncAvailability();
  }
  function applySlotsNumber() {
    const num = q("#s7SlotsNum");
    const raw = num.value.trim();
    if (raw === "") { slotsError = ""; syncAvailability(); return; }
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > 99) {
      slotsError = "Slots must be a whole number from 0 to 99. The saved text was not changed.";
      syncAvailability(); return;
    }
    slotsError = "";
    if (!writeSlotsNumber(n)) num.value = parseSlots(q("#commissionSlots").value).num ?? "";
    syncAvailability();
  }
  function syncAvailability() {
    const panel = q("#commissionStatusPanel");
    if (!panel || !panel.dataset.s7Ready) return;
    const select = q("#commissionAvailability", panel);
    const batch = q("#commissionBatch", panel);
    const slots = q("#commissionSlots", panel);
    const statusBtns = qa(".s7-status-btn", panel);
    /* A saved legacy status outside the 4 options leaves the select
       empty and nothing checked; keep the group keyboard-reachable by
       giving the first button the roving tab stop then. */
    const anyChecked = statusBtns.some((b) => b.dataset.s7Status === select.value);
    statusBtns.forEach((b, i) => {
      const on = b.dataset.s7Status === select.value;
      setAttr(b, "aria-checked", String(on));
      const ti = on || (!anyChecked && i === 0) ? 0 : -1;
      if (b.tabIndex !== ti) b.tabIndex = ti;
    });
    const ico = q(".s7-pv-ico", panel);
    if (ico && ico.dataset.s7For !== select.value) {
      ico.dataset.s7For = select.value;
      ico.innerHTML = statusIcon(select.value);
    }
    /* Batch pickers follow the text only when the text itself changed
       (load/save/custom typing), never while the owner is mid-pick. */
    if (batch.value !== lastBatchText) {
      lastBatchText = batch.value;
      const p = parseBatch(batch.value);
      const monthSel = q("#s7BatchMonth", panel), yearSel = q("#s7BatchYear", panel);
      if (p.year && !q('option[value="' + p.year + '"]', yearSel)) {
        const o = document.createElement("option");
        o.value = p.year; o.textContent = p.year; yearSel.appendChild(o);
      }
      monthSel.value = p.month; yearSel.value = p.year;
      const legacy = q("#s7BatchLegacy", panel);
      if (legacy.hidden === p.legacy) legacy.hidden = !p.legacy;
      if (p.legacy && legacy.dataset.s7For !== batch.value) {
        legacy.dataset.s7For = batch.value;
        legacy.innerHTML = "<b>Custom batch kept as-is:</b> “" + escHtml(batch.value.trim()) +
        "”. Pick a month and year only if you want to replace it.";
      }
    }
    if (slots.value !== lastSlotsText) {
      lastSlotsText = slots.value;
      const p = parseSlots(slots.value);
      const num = q("#s7SlotsNum", panel);
      if (document.activeElement !== num) num.value = p.num == null ? "" : String(p.num);
      const legacy = q("#s7SlotsLegacy", panel);
      if (legacy.hidden === p.legacy) legacy.hidden = !p.legacy;
      if (p.legacy && legacy.dataset.s7For !== slots.value) {
        legacy.dataset.s7For = slots.value;
        legacy.innerHTML = "<b>Custom slots text kept as-is:</b> “" + escHtml(slots.value.trim()) +
        "”. Use − / + or type a number only if you want to replace it.";
      }
    }
    const num = q("#s7SlotsNum", panel);
    const parsed = parseSlots(slots.value);
    const current = num.value === "" ? parsed.num : Number(num.value);
    const minus = q("#s7SlotsMinus", panel), plus = q("#s7SlotsPlus", panel);
    if (minus.disabled !== (current === 0)) minus.disabled = current === 0;
    if (plus.disabled !== (current === 99)) plus.disabled = current === 99;
    setFieldMsg(num, "error", slotsError);
    setText(q("#s7SlotsShown", panel), slots.value.trim()
      ? "Shown on Home as: “" + slots.value.trim() + "”"
      : "Shown on Home as: “Check back for available slots” (fallback, slots empty)");
    /* Saved vs unsaved preview, against the saved settings source.
       No commission_status saved yet is its own state: the form default
       ("Open") must not be presented as saved/live. */
    const savedRaw = typeof settings !== "undefined" ? settings.commission_status : null;
    const hasSaved = !!(savedRaw && typeof savedRaw === "object" &&
      (savedRaw.status || savedRaw.batch || savedRaw.slots));
    const saved = hasSaved ? savedRaw : {};
    const form = { status: select.value, batch: batch.value.trim(), slots: slots.value.trim() };
    const savedForm = { status: saved.status || "Open", batch: String(saved.batch || "").trim(),
      slots: String(saved.slots || "").trim() };
    const dirty = JSON.stringify(form) !== JSON.stringify(savedForm);
    const badge = q("#s7PreviewState", panel);
    if (badge) {
      const cls = "s7-preview-state " + (dirty || !hasSaved ? "is-unsaved" : "is-saved");
      if (badge.className !== cls) badge.className = cls;
      setText(badge, dirty ? "Unsaved preview — not live yet"
        : hasSaved ? "Saved — live on Home" : "Not set yet — save to publish");
    }
    const line = q("#s7SavedLine", panel);
    const lineSig = JSON.stringify(savedForm) + dirty + hasSaved;
    if (line && line.dataset.s7Sig !== lineSig) { line.dataset.s7Sig = lineSig;
      line.innerHTML = hasSaved
        ? "<b>Currently live:</b> " + escHtml(savedForm.status) + " · " +
          escHtml(savedForm.batch || "Batch details will appear here") + " · " +
          escHtml(savedForm.slots || "Check back for available slots") +
          (dirty ? " — Overview and the top bar keep showing this until you save." : "")
        : "<b>Not set yet:</b> no commission status has been saved — Home shows its " +
          "fallback until you save this page.";
    }
  }
  async function saveStatusLocked() {
    if (saving.status) return;
    const panel = q("#commissionStatusPanel");
    const bar = q(".save-row", panel);
    const errEl = saveErrorEl(bar, "s7StatusSaveError");
    if (slotsError) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Cannot save yet — " + slotsError + " Nothing was saved."); }
      q("#s7SlotsNum", panel).focus();
      return;
    }
    if (errEl) errEl.hidden = true;
    saving.status = true;
    const snapshot = new Map();
    lockPanel(panel, true, snapshot);
    const btn = q("#saveCommissionStatus", panel);
    const label = btn.textContent;
    btn.textContent = "Saving…";
    setText(q("#statusDirty", panel), "Saving… controls locked");
    try {
      await saveSetting("commission_status", statusFormValue());
      renderCommissionStatus();
      if (typeof renderOverview === "function") renderOverview();
      lastBatchText = null; lastSlotsText = null;
    } catch (err) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Save failed — your draft is kept. " + (err.message || "Please try again.")); }
      q("#globalMessage").textContent = err.message || "Save failed.";
      if (typeof syncStatusPreview === "function") syncStatusPreview();
    } finally {
      saving.status = false;
      lockPanel(panel, false, snapshot);
      btn.textContent = label;
      syncAvailability();
    }
  }

  /* ================= Site Identity + F-084 Most edited ================= */
  const GROUP_NAMES = [
    ["Studio Information", "Name, slogan, footer and welcome gate"],
    ["Homepage Headings", "Big title of each section, with its pink italic ending"],
    ["Homepage Descriptions", "Sentence under each section heading"],
    ["Call to Action", "The panel above the footer"],
    ["Branding & Logo", "Upload a replacement, pick from Media Library, or reset to the current one"],
  ];
  const EDIT_COUNTS_KEY = "pv_admin_identity_edit_counts_v1";
  function loadEditCounts() {
    try {
      const raw = JSON.parse(localStorage.getItem(EDIT_COUNTS_KEY) || "null");
      if (raw && raw.counts && typeof raw.counts === "object") return raw;
    } catch (e) { /* storage unavailable: honest empty state */ }
    return { counts: {}, since: null };
  }
  function recordIdentityEdits(changedKeys) {
    if (!changedKeys.length) return;
    const data = loadEditCounts();
    if (!data.since) data.since = new Date().toISOString().slice(0, 10);
    changedKeys.forEach((k) => { data.counts[k] = (data.counts[k] || 0) + 1; });
    try { localStorage.setItem(EDIT_COUNTS_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }
  let mostEditedOn = false;
  const identityPending = new Map(); // slot key -> seq
  const identityLatest = new Map();
  const identityRetry = new Map();
  let identitySeq = 0, identityApplying = false;

  function identityWrap() { return q("#identityFields"); }
  function slotStatusEl(key) {
    const card = q('[data-identity-card="' + key + '"]');
    return card ? q(".s7-slot-status", card) : null;
  }
  function setSlotStatus(key, message, state, retry) {
    const el = slotStatusEl(key);
    if (!el) return;
    el.dataset.s7State = state || "";
    el.textContent = message || "";
    if (retry && identityRetry.has(key)) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn alt s7-retry"; b.textContent = "Retry upload";
      b.dataset.s7IdentityRetry = key;
      el.appendChild(b);
    }
  }
  function syncIdentitySaveState() {
    const busy = identityPending.size > 0;
    const save = q("#saveIdentity"), discard = q("#identityDiscard");
    if (save && !saving.identity) {
      save.disabled = busy;
      save.title = busy ? "Save is disabled until the image upload finishes." : "";
    }
    if (discard && !saving.identity) {
      /* Disabled only while an upload is pending; afterwards restore
         from the draft state (same dirty rule as the existing
         updateState) so Discard never stays stuck disabled after an
         upload succeeds, fails, or is ignored as not-latest. */
      const snapshot = typeof identitySnapshot !== "undefined" ? identitySnapshot : {};
      const dirty = qa("[data-identity-field]").some(
        (f) => f.value.trim() !== (snapshot[f.dataset.identityField] || ""));
      discard.disabled = busy || !dirty;
    }
  }
  function buildIdentity() {
    const wrap = identityWrap();
    if (!wrap || !q("[data-identity-group]", wrap)) return;
    qa("[data-identity-group]", wrap).forEach((g, i) => {
      const name = GROUP_NAMES[i];
      if (!name) return;
      setText(q(".idn-group-title", g), name[0]);
      setText(q(".idn-group-desc", g), name[1]);
    });
    qa("[data-identity-jump]", wrap).forEach((chip, i) => {
      if (GROUP_NAMES[i]) setText(chip, GROUP_NAMES[i][0]);
    });
    /* Brand preview at the top of Studio Information. */
    const firstGrid = q('[data-identity-group="0"] .idn-grid', wrap);
    if (firstGrid && !q(".s7-brand-preview", firstGrid)) {
      const bp = document.createElement("div");
      bp.className = "s7-brand-preview";
      bp.innerHTML = '<p class="s7-bp-cap">Preview — navbar &amp; footer</p>' +
        '<div class="s7-bp-name" data-s7-bp="brand_name"></div>' +
        '<div class="s7-bp-slogan" data-s7-bp="slogan"></div>' +
        '<div class="s7-bp-foot" data-s7-bp="footer_tagline"></div>';
      firstGrid.prepend(bp);
    }
    /* F-084 toggle carries aria-pressed from the start, not only after
       the first toggle. */
    const mostBtn = mostEditedButton();
    if (mostBtn) setAttr(mostBtn, "aria-pressed", String(mostEditedOn));
    /* Image slots: media picker + per-slot status line. */
    qa(".idn-slot", wrap).forEach((card) => {
      const key = card.dataset.identityCard;
      const field = q("[data-identity-field]", card);
      const img = q("[data-identity-preview]", card);
      if (img && !img.dataset.s7Default) img.dataset.s7Default = img.getAttribute("src") || "";
      if (field) {
        /* Stage 7 owns the one Pick from Media button per slot: mark
           the field so the existing injector in admin-inline.js does
           not add a second one, and drop any injector button that
           already landed in this slot before this ran. */
        field.dataset.mediaPickAdded = "1";
        qa(".media-pick-btn", card).forEach((b) => b.remove());
      }
      const actions = q(".idn-slot-actions", card);
      if (actions && field && !q("[data-s7-pick]", actions)) {
        const pick = document.createElement("button");
        pick.type = "button"; pick.className = "btn alt"; pick.textContent = "Pick from Media";
        pick.dataset.s7Pick = key;
        pick.setAttribute("data-media-pick-for", field.id);
        pick.setAttribute("data-media-pick-type", "image");
        actions.appendChild(pick);
      }
      if (!q(".s7-slot-status", card)) {
        const st = document.createElement("p");
        st.className = "s7-slot-status"; st.setAttribute("role", "status");
        card.appendChild(st);
      }
    });
    const bar = q("#identitySaveBar", wrap);
    if (bar) saveErrorEl(bar, "s7IdentitySaveError");
    syncIdentityChrome();
    if (mostEditedOn) applyMostEdited(false);
  }
  function identityFieldValue(key) {
    const f = q('[data-identity-field="' + key + '"]');
    return f ? f.value.trim() : "";
  }
  function syncIdentityChrome() {
    const wrap = identityWrap();
    if (!wrap) return;
    const snapshot = typeof identitySnapshot !== "undefined" ? identitySnapshot : {};
    qa("[data-identity-card]", wrap).forEach((card) => {
      const changed = qa("[data-identity-field]", card)
        .some((f) => f.value.trim() !== (snapshot[f.dataset.identityField] || ""));
      card.classList.toggle("s7-changed", changed);
    });
    qa("[data-s7-bp]", wrap).forEach((el) => {
      const key = el.dataset.s7Bp;
      const field = q('[data-identity-field="' + key + '"]', wrap);
      setText(el, identityFieldValue(key) || (field ? field.placeholder : ""));
    });
    syncIdentitySaveState();
  }
  function mostEditedButton() {
    return qa(".pv-idn-tools .btn").find((b) => b.textContent.trim() === "Most edited") || null;
  }
  function cardEditCount(card, counts) {
    return qa("[data-identity-field]", card)
      .reduce((sum, f) => sum + (counts[f.dataset.identityField] || 0), 0);
  }
  function clearMostEditedChrome() {
    qa(".s7-most-count").forEach((b) => b.remove());
    const note = q("#s7MostNote");
    if (note) note.remove();
  }
  function applyMostEdited(focusFirst) {
    const wrap = identityWrap();
    if (!wrap) return;
    const btn = mostEditedButton();
    if (btn) setAttr(btn, "aria-pressed", String(mostEditedOn));
    if (!mostEditedOn) { clearMostEditedChrome(); return; }
    const data = loadEditCounts();
    const counts = data.counts;
    let shown = 0, first = null;
    const sigParts = [];
    qa("[data-identity-card]", wrap).forEach((card) => {
      const n = cardEditCount(card, counts);
      if (card.hidden !== (n === 0)) card.hidden = n === 0;
      if (n > 0) { shown++; if (!first) first = card; sigParts.push(card.dataset.identityCard + ":" + n); }
    });
    qa("[data-identity-group]", wrap).forEach((g) => {
      const hide = qa("[data-identity-card]", g).every((c) => c.hidden);
      if (g.hidden !== hide) g.hidden = hide;
      if (!hide && !g.open) g.open = true;
    });
    /* Rebuild note/chips only when the result actually changed; this runs
       from the mutation observer and must not retrigger itself. */
    const sig = sigParts.join(",") + "|" + (data.since || "");
    const existing = q("#s7MostNote", wrap);
    if (!existing || existing.dataset.s7Sig !== sig) {
      clearMostEditedChrome();
      qa("[data-identity-card]", wrap).forEach((card) => {
        const n = cardEditCount(card, counts);
        if (n > 0) {
          const chip = document.createElement("button");
          chip.type = "button"; chip.className = "s7-most-count";
          chip.textContent = "Edited \u00d7" + n + " \u2014 go to field";
          chip.dataset.s7GotoCard = card.dataset.identityCard;
          const row = q(".idn-label-row", card) || card;
          row.appendChild(chip);
        }
      });
      const tools = q(".pv-idn-tools", wrap);
      const note = document.createElement("div");
      note.className = "s7-most-note"; note.id = "s7MostNote"; note.setAttribute("role", "status");
      note.dataset.s7Sig = sig;
      if (!shown) {
        note.innerHTML = "<b>No edit history yet in this browser.</b> Most edited will list the fields " +
          "you change and save here from now on. Edits made before this tracking, or in another " +
          "browser, were not recorded \u2014 nothing is guessed.";
      } else {
        note.innerHTML = "<b>Most edited:</b> " + shown + " field" + (shown === 1 ? "" : "s") +
          " you changed and saved in this browser" + (data.since ? " since " + escHtml(data.since) : "") +
          ". Counts are local to this browser only.";
        const clear = document.createElement("button");
        clear.type = "button"; clear.className = "btn alt"; clear.textContent = "Clear edit history";
        clear.dataset.s7ClearHistory = "1";
        note.appendChild(clear);
      }
      if (tools) tools.after(note); else wrap.prepend(note);
    }
    if (focusFirst && first) {
      first.scrollIntoView({ block: "center" });
      const field = q("[data-identity-field]", first);
      if (field) field.focus({ preventScroll: true });
    }
  }
  function setMostEdited(on, focusFirst) {
    mostEditedOn = on;
    const wrap = identityWrap();
    if (on && wrap) {
      qa(".pv-idn-tools .btn", wrap).forEach((b) => {
        if (b.textContent.trim() !== "Most edited") b.setAttribute("aria-pressed", "false");
      });
      const search = q("#identitySearch", wrap);
      if (search && search.value) {
        search.value = "";
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    if (!on && wrap) {
      qa("[data-identity-card]", wrap).forEach((c) => { c.hidden = false; });
      qa("[data-identity-group]", wrap).forEach((g) => { g.hidden = false; });
    }
    applyMostEdited(focusFirst);
  }
  async function runIdentityUpload(key, file) {
    const seq = ++identitySeq;
    identityLatest.set(key, seq);
    identityPending.set(key, seq);
    identityRetry.delete(key);
    setSlotStatus(key, "Uploading image… Save is disabled until it finishes.", "uploading");
    syncIdentitySaveState();
    try {
      await validateIdentityImage(file, key);
      const url = await uploadAdminImage(file, "identity", key);
      if (identityLatest.get(key) !== seq) {
        setSlotStatus(key, "Upload finished but was not applied — your newer choice was kept. " +
          "The uploaded file is kept in Storage.", "uploaded");
        return;
      }
      const wrap = identityWrap();
      const field = wrap && q('[data-identity-field="' + key + '"]', wrap);
      if (!field) return;
      identityApplying = true;
      field.value = url;
      const img = q('[data-identity-preview="' + key + '"]', wrap);
      if (img) img.src = url;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
      identityApplying = false;
      setSlotStatus(key, "Uploaded — not saved yet. Press Save site identity to publish it. " +
        "The previous file is kept in Storage, even after you save.", "uploaded");
      q("#globalMessage").textContent = "Image uploaded. Press Save site identity to publish it.";
    } catch (err) {
      if (identityLatest.get(key) === seq) {
        identityRetry.set(key, file);
        setSlotStatus(key, "Upload failed — nothing was changed. " + (err.message || "Please try again."),
          "error", true);
        q("#globalMessage").textContent = err.message || "Upload failed.";
      }
    } finally {
      if (identityPending.get(key) === seq) identityPending.delete(key);
      syncIdentitySaveState();
      syncIdentityChrome();
    }
  }
  async function saveIdentityLocked() {
    if (saving.identity) return;
    const panel = q("#identityPanel"), wrap = identityWrap();
    if (!wrap) return;
    if (identityPending.size) {
      showToast("Wait for the image upload to finish before saving.", "error");
      return;
    }
    const bar = q("#identitySaveBar", wrap);
    const errEl = saveErrorEl(bar, "s7IdentitySaveError");
    const snapshot = typeof identitySnapshot !== "undefined" ? identitySnapshot : {};
    /* New/changed image URLs must be HTTPS; an unchanged legacy value is
       kept as-is (the server may still reject it — draft is kept then). */
    const badImage = qa('[data-identity-field$="_url"]', wrap).find((f) => {
      const v = f.value.trim();
      return v && v !== (snapshot[f.dataset.identityField] || "") && !/^https:\/\//i.test(v);
    });
    if (badImage) {
      const details = badImage.closest("details");
      if (details) details.open = true;
      const group = badImage.closest("[data-identity-group]");
      if (group) { group.hidden = false; group.open = true; }
      badImage.hidden = false;
      setFieldMsg(badImage, "error", "Identity image URLs must use HTTPS.");
      if (errEl) { errEl.hidden = false; setText(errEl, "Cannot save yet — an image URL must use HTTPS. Nothing was saved; your draft is kept."); }
      badImage.scrollIntoView({ block: "center" });
      badImage.focus({ preventScroll: true });
      return;
    }
    const value = {}, changedKeys = [];
    qa("[data-identity-field]", wrap).forEach((f) => {
      const v = f.value.trim();
      if (v) value[f.dataset.identityField] = v;
      if (v !== (snapshot[f.dataset.identityField] || "")) changedKeys.push(f.dataset.identityField);
    });
    if (errEl) errEl.hidden = true;
    saving.identity = true;
    const lockSnapshot = new Map();
    lockPanel(panel, true, lockSnapshot);
    const btn = q("#saveIdentity", wrap);
    const label = btn ? btn.textContent : "";
    if (btn) btn.textContent = "Saving…";
    setText(q("#identityDirty", wrap), "Saving… controls locked");
    try {
      await saveSetting("site_identity", value);
      recordIdentityEdits(changedKeys);
      mostEditedOn = false;
      renderIdentity();
    } catch (err) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Save failed — your draft is kept. " + (err.message || "Please try again.")); }
      q("#globalMessage").textContent = err.message || "Save failed.";
    } finally {
      saving.identity = false;
      lockPanel(panel, false, lockSnapshot);
      const btnNow = q("#saveIdentity");
      if (btnNow && btnNow === btn) btnNow.textContent = label;
      buildIdentity();
    }
  }

  /* ================= Studio Links ================= */
  const FIXED_LINKS = [
    { key: "discord", id: "discordLink", name: "Discord", type: "url", icon: '<path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z"/>' },
    { key: "vgen", id: "vgenLink", name: "VGen", type: "url", letter: "V" },
    { key: "email", id: "emailLink", name: "Email", type: "email", icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>' },
    { key: "twitter", id: "twitterLink", name: "Twitter / X", type: "url", letter: "X" },
    { key: "portfolio", id: "portfolioLink", name: "Portfolio", type: "url", icon: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>' },
    { key: "youtube", id: "youtubeLink", name: "YouTube", type: "url", icon: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="m10.5 9.5 5 2.5-5 2.5z"/>' },
  ];
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  function platformIcon(label) {
    const l = String(label || "").toLowerCase();
    if (l.includes("instagram")) return { letter: "◎" };
    if (l.includes("tiktok")) return { letter: "♪" };
    if (l.includes("soundcloud")) return { letter: "☁" };
    if (l.includes("youtube")) return { icon: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="m10.5 9.5 5 2.5-5 2.5z"/>' };
    if (l.includes("discord")) return { icon: FIXED_LINKS[0].icon };
    if (l.includes("twitter") || l === "x" || l.includes("x.com")) return { letter: "X" };
    if (l.includes("vgen")) return { letter: "V" };
    if (l.includes("mail")) return { icon: FIXED_LINKS[2].icon };
    if (l.includes("spotify")) return { letter: "S" };
    return { icon: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>' };
  }
  function iconHtml(spec) {
    return spec.letter ? escHtml(spec.letter)
      : '<svg viewBox="0 0 24 24" aria-hidden="true">' + spec.icon + "</svg>";
  }
  function savedLinks() {
    return (typeof settings !== "undefined" && settings.studio_links) || {};
  }
  /* Returns {error} / {warn} / {} for one value. New or changed web URLs
     must be HTTPS and email must be valid; an unchanged legacy value is
     kept as-is with a warning, never silently dropped. */
  function validateLinkValue(type, value, savedValue) {
    const v = String(value || "").trim();
    if (!v) return {};
    if (type === "email") {
      if (EMAIL_RE.test(v)) return {};
      if (savedValue != null && v === String(savedValue).trim()) {
        return { warn: "Legacy format kept as-is. New or changed email addresses must be valid; " +
          "the server may reject this value on save." };
      }
      return { error: "Enter a valid contact email address." };
    }
    let ok = false;
    try { ok = new URL(v).protocol === "https:"; } catch (e) { ok = false; }
    if (ok) return {};
    if (savedValue != null && v === String(savedValue).trim()) {
      return { warn: "Legacy format kept as-is. New or changed links must use HTTPS; " +
        "the server may reject this value on save." };
    }
    return { error: "Use an HTTPS URL (https://…)." };
  }
  function openHref(type, value) {
    const v = String(value || "").trim();
    if (!v) return "";
    if (type === "email") return EMAIL_RE.test(v) ? "mailto:" + v : "";
    try { return new URL(v).protocol === "https:" ? v : ""; } catch (e) { return ""; }
  }
  function syncOpenLink(anchor, type, value, name) {
    const href = openHref(type, value);
    anchor.classList.toggle("is-disabled", !href);
    setAttr(anchor, "aria-disabled", String(!href));
    if (href) { if (anchor.getAttribute("href") !== href) anchor.href = href; }
    else if (anchor.hasAttribute("href")) anchor.removeAttribute("href");
    const title = href ? "Open " + name + (type === "email" ? " in your mail app" : " in a new tab")
      : "Add a valid " + (type === "email" ? "email" : "HTTPS URL") + " to open this link";
    if (anchor.title !== title) anchor.title = title;
  }
  function buildLinks() {
    const panel = q("#linksPanel");
    if (!panel) return;
    FIXED_LINKS.forEach((spec) => {
      const input = q("#" + spec.id, panel);
      if (!input) return;
      const cell = input.parentElement;
      if (!cell.dataset.s7Link) {
        cell.dataset.s7Link = spec.key;
        const label = q("label", cell);
        const head = document.createElement("div");
        head.className = "s7-link-head";
        const ico = document.createElement("span");
        ico.className = "s7-link-ico"; ico.setAttribute("aria-hidden", "true");
        ico.innerHTML = iconHtml(spec);
        if (label) { label.before(head); head.append(ico, label); }
        const actions = document.createElement("div");
        actions.className = "s7-link-actions";
        actions.innerHTML = '<a class="s7-open" target="_blank" rel="noopener noreferrer">Open link</a>' +
          '<button type="button" class="btn alt s7-copy" data-s7-copy-for="' + spec.id + '">Copy</button>';
        cell.appendChild(actions);
      }
      syncOpenLink(q(".s7-open", cell), spec.type, input.value, spec.name);
    });
    qa(".custom-link-row", panel).forEach((row) => {
      const labelInput = q("[data-custom-label]", row);
      const urlInput = q("[data-custom-url]", row);
      const controls = q(".custom-link-controls", row);
      if (!labelInput || !urlInput || !controls) return;
      let ico = q(".s7-custom-ico", row);
      if (!ico) {
        ico = document.createElement("span");
        ico.className = "s7-link-ico s7-custom-ico"; ico.setAttribute("aria-hidden", "true");
        row.prepend(ico);
        const open = document.createElement("a");
        open.className = "s7-open"; open.textContent = "Open";
        open.target = "_blank"; open.rel = "noopener noreferrer";
        const copy = document.createElement("button");
        copy.type = "button"; copy.className = "btn alt s7-copy"; copy.textContent = "Copy";
        copy.dataset.s7CopyRow = "1";
        controls.prepend(open, copy);
      }
      const spec = platformIcon(labelInput.value);
      const html = iconHtml(spec);
      if (ico.innerHTML !== html) ico.innerHTML = html;
      syncOpenLink(q(".s7-open", row), "url", urlInput.value, labelInput.value.trim() || "custom link");
      const remove = q("[data-custom-remove]", row);
      if (remove) setAttr(remove, "aria-label",
        "Remove link" + (labelInput.value.trim() ? " " + labelInput.value.trim() : ""));
    });
    const saveRow = q(".save-row", panel);
    if (saveRow) {
      saveRow.classList.add("s7-sticky");
      saveErrorEl(saveRow, "s7LinksSaveError");
    }
  }
  function validateLinks() {
    const saved = savedLinks();
    const savedCustom = new Set((Array.isArray(saved.custom_links) ? saved.custom_links : [])
      .map((i) => String(i.label || "").trim() + "\n" + String(i.url || "").trim()));
    let firstBad = null;
    FIXED_LINKS.forEach((spec) => {
      const input = q("#" + spec.id);
      if (!input) return;
      const r = validateLinkValue(spec.type, input.value, saved[spec.key]);
      /* Always write the error state, including clearing it: a fixed
         value must not keep showing the old error until Save. */
      setFieldMsg(input, "error", r.error || "");
      setFieldMsg(input, "warn", r.warn || "");
      if (r.error && !firstBad) firstBad = { input, message: spec.name + ": " + r.error };
    });
    qa(".custom-link-row").forEach((row) => {
      const labelInput = q("[data-custom-label]", row);
      const urlInput = q("[data-custom-url]", row);
      const label = labelInput.value.trim(), url = urlInput.value.trim();
      const legacy = savedCustom.has(label + "\n" + url) ? url : null;
      let r = validateLinkValue("url", url, legacy);
      if (!label || !url) r = { error: "Each custom link needs a label and an HTTPS URL. Remove any empty row." };
      if (label.length > 40) r = { error: "Custom link labels must be 40 characters or fewer." };
      const target = !label ? labelInput : urlInput;
      const other = target === labelInput ? urlInput : labelInput;
      /* Clear the non-target field first (stale aria-invalid when the
         error moves label<->URL; both share one message element in
         the row), then write/clear the target's error. */
      setFieldMsg(other, "error", "");
      setFieldMsg(target, "error", r.error || "");
      setFieldMsg(urlInput, "warn", r.warn || "");
      if (r.error && !firstBad) firstBad = { input: target, message: (label || "Custom link") + ": " + r.error };
    });
    return firstBad;
  }
  async function saveLinksLocked() {
    if (saving.links) return;
    const panel = q("#linksPanel");
    const bar = q(".save-row", panel);
    const errEl = saveErrorEl(bar, "s7LinksSaveError");
    const bad = validateLinks();
    if (bad) {
      const details = bad.input.closest("details");
      if (details) details.open = true;
      if (errEl) { errEl.hidden = false; setText(errEl, "Cannot save yet — " + bad.message + " Nothing was saved; your draft is kept."); }
      q("#globalMessage").textContent = bad.message;
      bad.input.scrollIntoView({ block: "center" });
      bad.input.focus({ preventScroll: true });
      return;
    }
    if (errEl) errEl.hidden = true;
    saving.links = true;
    const snapshot = new Map();
    lockPanel(panel, true, snapshot);
    const btn = q("#saveLinks", panel);
    const label = btn.textContent;
    btn.textContent = "Saving…";
    setText(q("#linksDirty", panel), "Saving… controls locked");
    try {
      await saveSetting("studio_links", linksFormValue());
      renderLinks();
      if (typeof renderOverview === "function") renderOverview();
    } catch (err) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Save failed — your draft is kept. " + (err.message || "Please try again.")); }
      q("#globalMessage").textContent = err.message || "Save failed.";
      if (typeof syncLinksDirty === "function") syncLinksDirty();
    } finally {
      saving.links = false;
      lockPanel(panel, false, snapshot);
      btn.textContent = label;
      buildLinks();
    }
  }

  /* ================= wiring ================= */
  document.addEventListener("click", (e) => {
    if (e.target.closest("#saveCommissionStatus")) { e.preventDefault(); e.stopPropagation(); saveStatusLocked(); return; }
    if (e.target.closest("#saveIdentity")) { e.preventDefault(); e.stopPropagation(); saveIdentityLocked(); return; }
    if (e.target.closest("#saveLinks")) { e.preventDefault(); e.stopPropagation(); saveLinksLocked(); return; }
    const nav = e.target.closest("[data-tab],[data-goto-cms],[data-shell-nav]");
    if (nav && (saving.status || saving.identity || saving.links) && !e.defaultPrevented) {
      e.preventDefault(); e.stopPropagation();
      showToast("Wait for the current save to finish.", "error");
      return;
    }
    /* F-084: take over the broken hardcoded Most edited filter. */
    const most = mostEditedButton();
    if (most && e.target.closest(".pv-idn-tools .btn") === most) {
      e.preventDefault(); e.stopPropagation();
      setMostEdited(!mostEditedOn, true);
      return;
    }
    const gotoChip = e.target.closest("[data-s7-goto-card]");
    if (gotoChip) {
      const card = q('[data-identity-card="' + gotoChip.dataset.s7GotoCard + '"]');
      if (card) {
        const group = card.closest("[data-identity-group]");
        if (group) { group.hidden = false; group.open = true; }
        card.hidden = false;
        card.scrollIntoView({ block: "center" });
        const field = q("[data-identity-field]", card);
        if (field) field.focus({ preventScroll: true });
      }
      return;
    }
    if (e.target.closest("[data-s7-clear-history]")) {
      if (window.confirm("Clear the local Most edited history in this browser? Saved site identity values do not change.")) {
        try { localStorage.removeItem(EDIT_COUNTS_KEY); } catch (err) { /* ignore */ }
        applyMostEdited(false);
      }
      return;
    }
    const retry = e.target.closest("[data-s7-identity-retry]");
    if (retry) {
      const key = retry.dataset.s7IdentityRetry;
      const file = identityRetry.get(key);
      if (file) runIdentityUpload(key, file);
      return;
    }
    const copyFor = e.target.closest("[data-s7-copy-for]");
    if (copyFor) {
      const input = q("#" + copyFor.dataset.s7CopyFor);
      const spec = FIXED_LINKS.find((s) => s.id === copyFor.dataset.s7CopyFor);
      if (input && input.value.trim()) copyText(input.value.trim(), spec ? spec.name + " link" : "Link");
      else showToast("Nothing to copy yet — this field is empty.", "error");
      return;
    }
    const copyRow = e.target.closest("[data-s7-copy-row]");
    if (copyRow) {
      const row = copyRow.closest(".custom-link-row");
      const url = row && q("[data-custom-url]", row);
      const label = row && q("[data-custom-label]", row);
      if (url && url.value.trim()) copyText(url.value.trim(), (label.value.trim() || "Custom") + " link");
      else showToast("Nothing to copy yet — this link is empty.", "error");
      return;
    }
    const removeCustom = e.target.closest("[data-custom-remove]");
    if (removeCustom) {
      const row = removeCustom.closest(".custom-link-row");
      const label = row && q("[data-custom-label]", row);
      const name = label && label.value.trim() ? '"' + label.value.trim() + '"' : "this custom link";
      if (!window.confirm("Remove " + name + "? It disappears from the public Contact menu when you Save links.")) {
        e.preventDefault(); e.stopPropagation();
      }
      return; // existing remove handler runs
    }
  }, true);

  /* Identity upload: replace-confirm + pending lock + latest-wins
     (R-08..R-10 pattern), instead of the existing unguarded handler. */
  document.addEventListener("change", (e) => {
    const input = e.target.closest ? e.target.closest("[data-identity-file]") : null;
    if (!input) return;
    e.preventDefault(); e.stopPropagation();
    const key = input.dataset.identityFile;
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    if (identityPending.has(key)) {
      showToast("Wait for the current upload for this image to finish.", "error");
      return;
    }
    const current = identityFieldValue(key);
    if (current && !window.confirm("Replace the current image? The previous file is kept in Storage, " +
      "even after you Save site identity.")) return;
    runIdentityUpload(key, file);
  }, true);

  document.addEventListener("click", (e) => {
    /* Changed only / Empty-default take over from Most edited. */
    const toolBtn = e.target.closest(".pv-idn-tools .btn");
    if (toolBtn && toolBtn.textContent.trim() !== "Most edited" && mostEditedOn) {
      mostEditedOn = false;
      const btn = mostEditedButton();
      if (btn) btn.setAttribute("aria-pressed", "false");
      clearMostEditedChrome();
    }
    const reset = e.target.closest("[data-identity-reset]");
    if (reset) {
      const key = reset.dataset.identityReset;
      /* Reset is the owner's newest choice for this slot: latest-wins
         covers it too, so a still-pending upload must not overwrite
         the reset when it finishes (file stays kept in Storage). */
      if (identityPending.has(key)) identityLatest.set(key, ++identitySeq);
      syncIdentitySaveState();
      setTimeout(() => setSlotStatus(key,
        "Reset in draft — press Save site identity to publish the default. The previous file is kept in Storage.",
        "uploaded"), 0);
    }
    if (e.target.closest("#addCustomLink,[data-custom-up],[data-custom-down],[data-custom-remove]")) {
      setTimeout(buildLinks, 0);
    }
  });

  document.addEventListener("input", (e) => {
    const wrap = identityWrap();
    if (wrap && wrap.contains(e.target)) {
      const field = e.target.closest ? e.target.closest("[data-identity-field]") : null;
      if (field && /_url$/.test(field.dataset.identityField)) {
        const key = field.dataset.identityField;
        if (!identityApplying && identityPending.has(key)) {
          identityLatest.set(key, ++identitySeq);
          setSlotStatus(key, "Your newer choice was kept — the upload result will be ignored when it finishes. " +
            "The uploaded file is kept in Storage.", "uploaded");
        } else if (!identityApplying && !identityPending.has(key)) {
          const snapshot = typeof identitySnapshot !== "undefined" ? identitySnapshot : {};
          const changed = field.value.trim() !== (snapshot[key] || "");
          setSlotStatus(key, changed
            ? "Unsaved change — press Save site identity to publish it. The previous file is kept in Storage."
            : "", changed ? "uploaded" : "");
        }
        /* Clear a stale HTTPS error once the value is fixed/emptied,
           without waiting for the next Save attempt. */
        const vNow = field.value.trim();
        const snapNow = typeof identitySnapshot !== "undefined" ? identitySnapshot : {};
        if (!vNow || /^https:\/\//i.test(vNow) || vNow === (snapNow[key] || "")) {
          if (field.parentElement && q(":scope > .s7-field-error", field.parentElement)) {
            setFieldMsg(field, "error", "");
          }
        }
        const card = field.closest(".idn-slot");
        const img = card && q("[data-identity-preview]", card);
        if (img) {
          const v = field.value.trim();
          img.src = /^https:\/\//i.test(v) ? v : (img.dataset.s7Default || img.src);
        }
      }
      if (e.target.id === "identitySearch" && mostEditedOn && e.target.value.trim()) {
        mostEditedOn = false;
        const btn = mostEditedButton();
        if (btn) btn.setAttribute("aria-pressed", "false");
        clearMostEditedChrome();
      }
      syncIdentityChrome();
      if (mostEditedOn) requestAnimationFrame(() => applyMostEdited(false));
    }
    const linksPanel = q("#linksPanel");
    if (linksPanel && linksPanel.contains(e.target)) {
      buildLinks();
      validateLinks();
    }
  });
  /* No focusout validation: inserting an error line on blur shifts the
     layout between mousedown/mouseup and can swallow the Save click.
     Input validation + save validation cover it. */

  window.addEventListener("beforeunload", (e) => {
    const dirty = ["#statusDirty", "#linksDirty", "#identityDirty"]
      .some((s) => { const el = q(s); return el && el.classList.contains("is-dirty"); });
    if (dirty || saving.status || saving.identity || saving.links || identityPending.size) {
      e.preventDefault(); e.returnValue = "";
    }
  });

  function enhanceAll() {
    buildAvailability();
    buildIdentity();
    buildLinks();
    syncAvailability();
  }
  let enhanceScheduled = false;
  const observer = new MutationObserver(() => {
    if (enhanceScheduled) return;
    enhanceScheduled = true;
    requestAnimationFrame(() => { enhanceScheduled = false; enhanceAll(); });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("admin-dashboard-loaded", () => {
    lastBatchText = null; lastSlotsText = null;
    enhanceAll();
    validateLinks();
  });
  enhanceAll();
})();
