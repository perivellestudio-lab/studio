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
     No seeded, random or server statistics; honest empty state.
   - R14/R15: slots are a whole number 0-99 on every path and a batch
     pick needs month+year; invalid/empty/partial states block Save
     with a finish-or-cancel message, never silently saving the old
     value. R16: unchanged legacy non-HTTPS values are named and
     warned about before Save, sent verbatim only on confirm.
   - Round 2: reveal/focus works under identity search + Most Edited
     filters; a saved status outside the 4 options is retained
     verbatim (preview = payload) until explicitly replaced; numeric-
     looking custom slots variants error instead of passing as custom
     words; renaming a legacy custom link's label is warn-and-keep.
   - Round 3: punctuation variants of numeric custom slots text
     ("1.5 slots available!", "5 slots available.") error too; a saved
     legacy text is still retained verbatim. Mobile dirty-bar/Save
     overlap is fixed in admin-stage7.css. Empty saved status "" is
     baseline behaviour, deliberately unchanged this round. */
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

  /* Cards a reveal has forced visible (legacy/changed-http field under
     the search filter or Most Edited). applyMostEdited() runs from the
     mutation observer, so without this exemption it would re-hide the
     revealed card in the next frame and focus would be lost again.
     Cleared when Most Edited is freshly toggled on. */
  const revealedIdentityCards = new Set();
  /* R16/M-1: reveal a field and focus it, so a warning never points at
     a hidden field — including when the identity search filter set
     style.display="none" on the card AND its group, or Most Edited set
     group.hidden/card.hidden. Clear every such ancestor state, open
     every ancestor section/details, then scroll + focus. */
  function revealField(input, focus) {
    if (!input) return;
    const card = input.closest("[data-identity-card]");
    if (card) {
      revealedIdentityCards.add(card);
      card.hidden = false;
      const noResults = q("#identityNoResults");
      if (noResults) noResults.style.display = "none";
    }
    let el = input;
    while (el && el !== document.body) {
      if (el.style && el.style.display === "none") el.style.display = "";
      if (el.matches && el.matches("[data-identity-group]")) {
        el.hidden = false;
        el.open = true;
      } else if (el.tagName === "DETAILS") el.open = true;
      el = el.parentElement;
    }
    if (input.hidden) input.hidden = false;
    if (focus) {
      input.scrollIntoView({ block: "center" });
      input.focus({ preventScroll: true });
    }
  }
  /* R16: unchanged legacy values are warned about BEFORE Save, named
     field by field, with the section opened and the first field
     focused. They are sent exactly as saved if the owner confirms —
     never auto-deleted, never rewritten http -> https. The server
     stays the final check and may still reject; the draft is kept
     either way. Cancelling sends no PATCH. */
  function confirmLegacySave(items, kind) {
    if (!items.length) return true;
    items.forEach((it) => revealField(it.input, false));
    revealField(items[0].input, true);
    const lines = items.map((it) => "- " + it.name + " (\u201C" + it.value + "\u201D) " + it.issue).join("\n");
    const ok = window.confirm("Warning before saving — these saved " + kind + " are in an old format:\n" +
      lines + "\n\nSimple reason: browsers treat http:// as insecure, so new or changed " + kind +
      " must use https:// (and email must be a valid address). If you save, these values are sent " +
      "exactly as they are — not deleted and not changed to https automatically. The server is " +
      "the final check and may reject this save; your draft is kept if it does.\n\nSave anyway?");
    /* The dialog takes focus; on cancel put it back on the first legacy
       field (revealed above, even if it was filtered out). */
    if (!ok) revealField(items[0].input, true);
    return ok;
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
  function savedCommission() {
    const s = typeof settings !== "undefined" ? settings.commission_status : null;
    return s && typeof s === "object" ? s : {};
  }
  /* R14: slots validation is derived from the current DOM on every sync
     and again before Save — never from a stale error flag. Empty,
     zero and legacy/custom text are three different states: empty is
     valid only when the slots text itself is empty/custom (clearing
     the number while canonical text remains blocks Save instead of
     silently saving the old value), 0 is a real value, and an
     unchanged legacy text is retained verbatim. */
  function slotsValidation() {
    const num = q("#s7SlotsNum"), slots = q("#commissionSlots");
    if (!num || !slots) return {};
    const raw = num.value.trim(), text = slots.value.trim();
    const saved = String(savedCommission().slots || "").trim();
    const parsed = parseSlots(text);
    /* L-1: numeric-looking variants are errors, never silent custom
       text — comma decimals ("1,5 slots available", a plausible
       Indonesian typo), no space ("1.5slots"), a leading sign
       ("+5 slots available") and exponent form ("1e2 slots
       available") included. Round 3: punctuation around the same
       numeric phrase counts too — "1.5 slots available!",
       "5 slots available.", "(1.5 slots available)", "1.5!" — a
       trailing !/. must not turn a numeric typo into custom words.
       A saved legacy text is still retained verbatim below
       (text === saved); only an edited/new variant blocks. Words
       that are not numeric ("Only via DM!", "100 places left")
       stay valid custom text. */
    const numericInvalid =
      /^[(\[{"'“‘]?\s*[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?(?:[\s\-_]*slots?(?:[\s\-_]+available)?)?\s*(?:[.!?;,:~…*+\/\\|@#%^&=<>-]+[)\]}"'”’]?|[)\]}"'”’])?$/i.test(text) &&
      parsed.num == null;
    if (numericInvalid && text !== saved) {
      return { kind: "custom", el: slots, error: "Slots text \u201C" + text +
        "\u201D is not a whole number from 0 to 99 (write it like \u201C5 slots available\u201D). " +
        "Type a whole number above, or write custom text that is not a number. Nothing was saved." };
    }
    if (raw !== "") {
      if (!/^\d+$/.test(raw) || Number(raw) > 99) {
        return { kind: "invalid", el: num, error: "Slots must be a whole number from 0 to 99 " +
          "(no decimals). Fix the number \u2014 + and \u2212 will not change an invalid value, " +
          "and the current slots text was not changed." };
      }
      if (parsed.num !== Number(raw)) {
        return { kind: "mismatch", el: num, error: "The slots number (" + raw + ") does not match " +
          "the slots text \u201C" + (text || "empty") + "\u201D yet. Retype the number or use " +
          "+ / \u2212 to apply a number, or restore the number that matches the text. " +
          "Saving is blocked so neither value is saved silently." };
      }
      return {};
    }
    if (parsed.num != null) {
      return { kind: "empty", el: num, error: "Slots is empty, but the current text is \u201C" + text +
        "\u201D. Type a whole number from 0 to 99 (0 is allowed and does not change the status), " +
        "or clear Custom slots text if you really want no slots text. Saving is blocked so " +
        "the old value is not saved silently." };
    }
    return {};
  }
  /* R15: a batch pick is complete only when month AND year are picked
     and match the batch text. A partial pick (month only, year only,
     or both cleared while text remains) blocks Save with a
     finish-or-cancel message instead of silently saving the old
     batch. Pickers that match the text \u2014 including a saved
     month-only "December Batch" or custom text with empty pickers \u2014
     are untouched and retained verbatim. */
  function batchValidation() {
    const monthSel = q("#s7BatchMonth"), yearSel = q("#s7BatchYear"), batch = q("#commissionBatch");
    if (!monthSel || !yearSel || !batch) return {};
    const month = monthSel.value, year = yearSel.value, text = batch.value.trim();
    const parsed = parseBatch(text);
    if (month === parsed.month && year === parsed.year) return {};
    if (month && year) {
      return { kind: "mismatch", el: monthSel, cancel: true, error: "Batch pickers show " + month +
        " " + year + ", but the batch text is \u201C" + (text || "empty") + "\u201D. Pick the " +
        "month and year again to apply them, or cancel the batch change. Saving is blocked " +
        "so neither value is saved silently." };
    }
    if (!month && !year) {
      return { kind: "cleared", el: monthSel, cancel: true, error: "Batch month and year were " +
        "cleared, but the batch text is still \u201C" + text + "\u201D. Pick a month and year, " +
        "cancel the batch change to restore it, or clear Custom batch text if you really " +
        "want no batch. Saving is blocked so the old batch is not saved silently." };
    }
    const missing = month ? "year" : "month";
    return { kind: "partial", el: month ? yearSel : monthSel, cancel: true,
      error: "Batch is incomplete: " + (month ? month + " is picked but no year is picked"
        : "year " + year + " is picked but no month is picked") + ". Pick a " + missing +
        " to finish, or cancel the batch change. Saving is blocked \u2014 the current batch " +
        "text \u201C" + (text || "empty") + "\u201D will not be saved as if this pick were finished." };
  }
  function availabilityValidation() {
    const batch = batchValidation();
    if (batch.error) return batch;
    return slotsValidation();
  }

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
    const batchMonthOnly = document.createElement("p");
    batchMonthOnly.className = "s7-legacy"; batchMonthOnly.id = "s7BatchMonthOnly";
    batchMonthOnly.hidden = true;
    batchLegacy.after(batchMonthOnly);
    const batchError = document.createElement("p");
    batchError.className = "s7-field-error"; batchError.id = "s7BatchError";
    batchError.setAttribute("role", "alert"); batchError.hidden = true;
    batchMonthOnly.after(batchError);
    const batchCancel = document.createElement("button");
    batchCancel.type = "button"; batchCancel.className = "btn alt s7-batch-cancel";
    batchCancel.id = "s7BatchCancel"; batchCancel.textContent = "Cancel batch change";
    batchCancel.hidden = true;
    batchCancel.addEventListener("click", () => {
      /* Restore the pickers from the untouched batch text. */
      lastBatchText = null;
      syncAvailability();
      q("#s7BatchMonth", panel).focus();
    });
    batchError.after(batchCancel);
    const batchDetails = document.createElement("details");
    batchDetails.className = "s7-custom-text";
    batchDetails.innerHTML = '<summary>Custom batch text</summary>' +
      '<label for="commissionBatch">Batch text shown on Home</label>';
    batchCancel.after(batchDetails);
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
    /* R14: + / − never operate on an invalid or cleared value (the old
       bug turned 1.5 + plus into "2.5 slots available" and cleared
       the error). The error stays until the owner fixes the number. */
    const v = slotsValidation();
    if (v.error && v.kind !== "mismatch") {
      syncAvailability();
      num.focus();
      return;
    }
    const parsed = parseSlots(q("#commissionSlots").value);
    const raw = num.value.trim();
    let base = raw !== "" ? Number(raw) : parsed.num;
    if (base == null) base = delta > 0 ? 0 : 1; // empty/legacy: plus -> 1, minus -> 0
    const next = Math.min(99, Math.max(0, base + delta));
    if (next === parsed.num && raw === String(next)) { syncAvailability(); return; }
    if (writeSlotsNumber(next)) num.value = String(next);
    else num.value = parsed.num == null ? "" : String(parsed.num);
    syncAvailability();
  }
  function applySlotsNumber() {
    const num = q("#s7SlotsNum");
    const raw = num.value.trim();
    /* Empty/invalid: derived validation in syncAvailability shows the
       error and blocks Save; the slots text is left untouched. */
    if (raw === "" || !/^\d+$/.test(raw) || Number(raw) > 99) { syncAvailability(); return; }
    const n = Number(raw);
    if (parseSlots(q("#commissionSlots").value).num === n) { syncAvailability(); return; }
    if (!writeSlotsNumber(n)) {
      const parsed = parseSlots(q("#commissionSlots").value);
      num.value = parsed.num == null ? "" : String(parsed.num);
    }
    syncAvailability();
  }
  /* FAIL 1: a saved status outside the 4 options (e.g. "Open soon")
     must not vanish. renderCommissionStatus() assigns it to the
     <select>, which silently drops to "" — and a slots/batch-only
     Save then sent status:"" while the preview claimed "Open".
     Keep the legacy value verbatim instead: a real <option> in the
     select (so statusFormValue()/preview read exactly the payload)
     plus a checked radio button naming it as kept as-is. It is only
     replaced when the owner explicitly picks one of the 4 statuses;
     picking the legacy button again restores it before Save. Once a
     known status is saved, the legacy option/button are removed. */
  function ensureLegacyStatus(panel, select) {
    const rawStatus = savedCommission().status;
    const savedStatus = rawStatus == null ? "" : String(rawStatus);
    const legacy = savedStatus !== "" &&
      ![...select.options].some((o) => !o.dataset.s7LegacyStatus && o.value === savedStatus)
      ? savedStatus : "";
    let opt = q("option[data-s7-legacy-status]", select);
    let btn = q("[data-s7-legacy-status-btn]", panel);
    /* Capture before mutating: appending an <option> to a select whose
       value dropped to "" makes the browser auto-select the first
       option ("Open"), which would look like an explicit pick. */
    const beforeValue = select.value;
    if (!legacy) {
      if (opt) opt.remove();
      if (btn) btn.remove();
      return;
    }
    const previous = btn ? btn.dataset.s7Status : "";
    if (!opt) {
      opt = document.createElement("option");
      opt.dataset.s7LegacyStatus = "1";
      select.appendChild(opt);
    }
    if (opt.value !== legacy) { opt.value = legacy; opt.textContent = legacy; }
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "s7-status-btn s7-status-legacy";
      btn.dataset.s7LegacyStatusBtn = "1";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", "false");
      btn.addEventListener("click", () => setStatus(btn.dataset.s7Status, true));
      const group = q(".s7-status-group", panel);
      if (group) group.appendChild(btn);
    }
    if (btn.dataset.s7Status !== legacy) {
      btn.dataset.s7Status = legacy;
      btn.innerHTML = '<span class="s7-ico">' + statusIcon(legacy) + "</span><span>" +
        escHtml(legacy) + "<small>Saved status kept as-is — pick another status only " +
        "if you want to replace it</small></span>";
    }
    /* Restore the select when render dropped it to "" (or the saved
       legacy value itself changed under a still-legacy form). An
       explicit known pick is left alone — that is the owner editing. */
    if (beforeValue === "" || (previous && beforeValue === previous && previous !== legacy)) {
      select.value = legacy;
      if (typeof syncStatusPreview === "function") syncStatusPreview();
    }
  }
  function syncAvailability() {
    const panel = q("#commissionStatusPanel");
    if (!panel || !panel.dataset.s7Ready) return;
    const select = q("#commissionAvailability", panel);
    const batch = q("#commissionBatch", panel);
    const slots = q("#commissionSlots", panel);
    ensureLegacyStatus(panel, select);
    const statusBtns = qa(".s7-status-btn", panel);
    /* A saved legacy status gets its own checked button above; if
       nothing is checked (should not happen), keep the group
       keyboard-reachable via the first button's roving tab stop. */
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
      const monthOnly = q("#s7BatchMonthOnly", panel);
      const isMonthOnly = !!(p.month && !p.year);
      if (monthOnly && monthOnly.hidden === isMonthOnly) monthOnly.hidden = !isMonthOnly;
      if (monthOnly && isMonthOnly && monthOnly.dataset.s7For !== batch.value) {
        monthOnly.dataset.s7For = batch.value;
        monthOnly.innerHTML = "<b>Month-only batch kept as-is:</b> “" + escHtml(batch.value.trim()) +
          "” has no year. Saving other changes keeps this exact text; pick a year " +
          "only if you want to add one.";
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
    /* Derived R14/R15 validation, refreshed on every sync so an error
       can neither go stale nor be cleared by + / − or a picker. */
    const slotsVal = slotsValidation();
    const batchVal = batchValidation();
    slotsError = slotsVal.error || "";
    const rawNum = num.value.trim();
    const validNum = /^\d+$/.test(rawNum) && Number(rawNum) <= 99 ? Number(rawNum) : null;
    const minus = q("#s7SlotsMinus", panel), plus = q("#s7SlotsPlus", panel);
    /* Disabled only at a valid bound; invalid/empty keeps the buttons
       clickable so the click can re-assert the error, not fix it. */
    if (minus.disabled !== (validNum === 0)) minus.disabled = validNum === 0;
    if (plus.disabled !== (validNum === 99)) plus.disabled = validNum === 99;
    setFieldMsg(num, "error", slotsVal.error || "");
    setFieldMsg(slots, "error", slotsVal.kind === "custom" ? slotsVal.error : "");
    const batchErrEl = q("#s7BatchError", panel);
    if (batchErrEl) {
      if (batchErrEl.hidden === !!batchVal.error) batchErrEl.hidden = !batchVal.error;
      if (batchVal.error) setText(batchErrEl, batchVal.error);
    }
    const batchCancel = q("#s7BatchCancel", panel);
    if (batchCancel && batchCancel.hidden === !!batchVal.error) batchCancel.hidden = !batchVal.error;
    [q("#s7BatchMonth", panel), q("#s7BatchYear", panel)].forEach((sel) => {
      if (!sel) return;
      if (batchVal.error && batchVal.el === sel) setAttr(sel, "aria-invalid", "true");
      else if (sel.hasAttribute("aria-invalid")) sel.removeAttribute("aria-invalid");
    });
    const availError = batchVal.error || slotsVal.error || "";
    setText(q("#s7SlotsShown", panel), slotsVal.error
      ? "Cannot save yet — current slots text “" + (slots.value.trim() || "empty") +
        "” is unchanged and will not be saved until this is fixed."
      : slots.value.trim()
        ? "Shown on Home as: “" + slots.value.trim() + "”" +
          (parsed.num === 0 ? " (zero is a real value; it does not change the status automatically)" : "")
        : "Shown on Home as: “Check back for available slots” (fallback, slots empty — " +
          "empty is different from 0)");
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
    const dirty = JSON.stringify(form) !== JSON.stringify(savedForm) || !!availError;
    const badge = q("#s7PreviewState", panel);
    if (badge) {
      const cls = "s7-preview-state " + (dirty || !hasSaved ? "is-unsaved" : "is-saved");
      if (badge.className !== cls) badge.className = cls;
      /* Preview text always equals the actual payload text; when the
         form cannot save, the badge says so instead of "Saved". */
      setText(badge, availError ? "Unsaved — fix batch/slots before saving"
        : dirty ? "Unsaved preview — not live yet"
        : hasSaved ? "Saved — live on Home" : "Not set yet — save to publish");
    }
    const dirtyEl = q("#statusDirty", panel);
    if (dirtyEl && !saving.status) {
      if (availError) {
        setText(dirtyEl, "Unsaved changes — cannot save yet, fix batch/slots first");
        dirtyEl.classList.add("is-dirty");
      } else {
        /* Derive from form-vs-saved, not the inline snapshot: that
           snapshot was taken while a legacy status had dropped to ""
           in the select, so it would call a retained legacy status
           "unsaved" (and a slots-only save "saved as Open"). */
        setText(dirtyEl, dirty
          ? "Unsaved changes — preview only, not live yet"
          : "No unsaved changes");
        dirtyEl.classList.toggle("is-dirty", dirty);
      }
    }
    const line = q("#s7SavedLine", panel);
    const lineSig = JSON.stringify(savedForm) + dirty + hasSaved + availError;
    if (line && line.dataset.s7Sig !== lineSig) { line.dataset.s7Sig = lineSig;
      line.innerHTML = hasSaved
        ? "<b>Currently live:</b> " + escHtml(savedForm.status) + " · " +
          escHtml(savedForm.batch || "Batch details will appear here") + " · " +
          escHtml(savedForm.slots || "Check back for available slots") +
          (availError ? " — fix batch/slots above before saving; Overview and the top bar keep showing this."
            : dirty ? " — Overview and the top bar keep showing this until you save." : "")
        : "<b>Not set yet:</b> no commission status has been saved — Home shows its " +
          "fallback until you save this page.";
    }
  }
  async function saveStatusLocked() {
    if (saving.status) return;
    const panel = q("#commissionStatusPanel");
    const bar = q(".save-row", panel);
    const errEl = saveErrorEl(bar, "s7StatusSaveError");
    /* R14/R15: revalidate from the DOM right before Save, whatever
       path the values took to get here; no PATCH while invalid. */
    syncAvailability();
    const bad = availabilityValidation();
    if (bad.error) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Cannot save yet — " + bad.error + " Nothing was saved."); }
      const details = bad.el && bad.el.closest("details");
      if (details) details.open = true;
      if (bad.el) { bad.el.scrollIntoView({ block: "center" }); bad.el.focus({ preventScroll: true }); }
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
  function identityFieldLabel(field) {
    const card = field.closest("[data-identity-card]");
    const label = card && q('label[for="' + field.id + '"]', card);
    return (label && label.textContent.trim()) ||
      field.dataset.identityField.replace(/_/g, " ");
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
    /* R16: an unchanged legacy non-HTTPS image URL carries a visible
       warning on its card (not only inside the closed URL details). */
    qa('[data-identity-field$="_url"]', wrap).forEach((field) => {
      const card = field.closest("[data-identity-card]");
      if (!card) return;
      const v = field.value.trim();
      const legacy = !!v && v === (snapshot[field.dataset.identityField] || "") &&
        !/^https:\/\//i.test(v);
      let warn = q(":scope > .s7-legacy-warn", card);
      if (legacy && !warn) {
        warn = document.createElement("p");
        warn.className = "s7-field-warn s7-legacy-warn";
        card.appendChild(warn);
      }
      if (warn) {
        if (warn.hidden === legacy) warn.hidden = !legacy;
        if (legacy) setText(warn, "Legacy image URL kept as-is: " + identityFieldLabel(field) +
          " does not use HTTPS. It will not be deleted or changed to https automatically; " +
          "you will be warned before Save and the server may reject it.");
      }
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
      /* A card revealField() forced visible (legacy/changed-http field)
         stays visible; it is not counted as a Most Edited hit. */
      const hide = n === 0 && !revealedIdentityCards.has(card);
      if (card.hidden !== hide) card.hidden = hide;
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
    /* A fresh toggle is a fresh filter: revealed-card exemptions end. */
    revealedIdentityCards.clear();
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
      const group = badImage.closest("[data-identity-group]");
      if (group) group.hidden = false;
      badImage.hidden = false;
      const name = identityFieldLabel(badImage);
      setFieldMsg(badImage, "error", name + " must use HTTPS (https://…). Browsers treat " +
        "http:// as insecure and can block the image. It was not changed for you.");
      if (errEl) { errEl.hidden = false; setText(errEl, "Cannot save yet — " + name +
        " must use HTTPS. Nothing was saved; your draft is kept."); }
      revealField(badImage, true);
      return;
    }
    const value = {}, changedKeys = [];
    qa("[data-identity-field]", wrap).forEach((f) => {
      const v = f.value.trim();
      if (v) value[f.dataset.identityField] = v;
      if (v !== (snapshot[f.dataset.identityField] || "")) changedKeys.push(f.dataset.identityField);
    });
    /* R16: warn before Save about unchanged legacy image URLs that
       will be sent verbatim; cancelling sends nothing and counts
       nothing toward Most edited. */
    const legacyImages = qa('[data-identity-field$="_url"]', wrap)
      .filter((f) => {
        const v = f.value.trim();
        return v && v === (snapshot[f.dataset.identityField] || "") && !/^https:\/\//i.test(v);
      })
      .map((f) => ({ input: f, name: identityFieldLabel(f), value: f.value.trim(),
        issue: "does not use HTTPS" }));
    if (!confirmLegacySave(legacyImages, "image URLs")) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Save cancelled — legacy image URL(s) " +
        legacyImages.map((i) => i.name).join(", ") + " kept exactly as-is. Nothing was saved; your draft is kept."); }
      return;
    }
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
  let linkLegacyWarnings = [];
  function validateLinks() {
    const saved = savedLinks();
    /* L-2: a legacy custom link is identified by its unchanged URL,
       not the label+URL pair — renaming only the label is warn-and-
       keep (the URL goes out verbatim, named in the pre-save warning),
       not a hard HTTPS block. Counted per URL: each saved entry
       covers exactly one current row, so a newly added duplicate row
       carrying the same legacy URL is NOT covered and still blocks. */
    const savedCustomUrls = new Map();
    (Array.isArray(saved.custom_links) ? saved.custom_links : []).forEach((i) => {
      const url = String(i.url || "").trim();
      if (url) savedCustomUrls.set(url, (savedCustomUrls.get(url) || 0) + 1);
    });
    let firstBad = null;
    linkLegacyWarnings = [];
    FIXED_LINKS.forEach((spec) => {
      const input = q("#" + spec.id);
      if (!input) return;
      const r = validateLinkValue(spec.type, input.value, saved[spec.key]);
      /* Always write the error state, including clearing it: a fixed
         value must not keep showing the old error until Save. */
      setFieldMsg(input, "error", r.error || "");
      setFieldMsg(input, "warn", r.warn || "");
      if (r.warn) linkLegacyWarnings.push({ input, name: spec.name, value: input.value.trim(),
        issue: spec.type === "email" ? "is not a valid email format" : "does not use HTTPS" });
      if (r.error && !firstBad) firstBad = { input, message: spec.name + ": " + r.error };
    });
    qa(".custom-link-row").forEach((row) => {
      const labelInput = q("[data-custom-label]", row);
      const urlInput = q("[data-custom-url]", row);
      const label = labelInput.value.trim(), url = urlInput.value.trim();
      let legacy = null;
      if (url && (savedCustomUrls.get(url) || 0) > 0) {
        savedCustomUrls.set(url, savedCustomUrls.get(url) - 1);
        legacy = url;
      }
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
      if (r.warn && !r.error) linkLegacyWarnings.push({ input: urlInput,
        name: label || "Custom link", value: url, issue: "does not use HTTPS" });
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
      if (errEl) { errEl.hidden = false; setText(errEl, "Cannot save yet — " + bad.message + " Nothing was saved; your draft is kept."); }
      q("#globalMessage").textContent = bad.message;
      revealField(bad.input, true);
      return;
    }
    /* R16: warn before Save about unchanged legacy links sent
       verbatim; cancelling sends nothing, draft intact. */
    if (!confirmLegacySave(linkLegacyWarnings, "links")) {
      if (errEl) { errEl.hidden = false; setText(errEl, "Save cancelled — legacy link(s) " +
        linkLegacyWarnings.map((i) => i.name).join(", ") +
        " kept exactly as-is. Nothing was saved; your draft is kept."); }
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
      const field = card && q("[data-identity-field]", card);
      if (field) revealField(field, true);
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
