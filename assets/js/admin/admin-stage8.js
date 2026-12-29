/* Gate 4 Stage 8 — Legal & Forms, Settings hub, data export (Concept D).
   Overlay layer over the existing contracts only:
   - Legal/Forms records stay in admin-cms.js (same resources, endpoints,
     payloads, publish sequence: archive current published, then publish
     the draft). This file adds clarity and guards around them: which
     version is live / draft / historical, Save Draft kept separate from
     Publish, an accessible publish confirmation that names the impact,
     form-builder summary/preview/validation, and unsaved protection.
   - Nothing auto-publishes. Saving a draft never makes anything public,
     and the editor status field can no longer publish or archive a
     version by itself — Publish stays the one explicit action.
   - Published-version locking here is admin-UI enforcement only.
     Server-side legal locking is a known separate issue; this file does
     not claim the frontend is server enforcement.
   - Settings is a hub of shortcuts to the pages that already own each
     setting (Availability, Identity, Links, Player, Services, Legal).
     No setting is duplicated or invented here. CSV export reuses the
     existing Commissions export unchanged. JSON export is NOT enabled
     (privacy review pending — proposal in the builder report only).
   - Acceptance records are untouched: old commissions keep their
     submission snapshot (form schema + Terms version + accepted-at). */
(function () {
  "use strict";
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (v) => String(v == null ? "" : v)
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const LEGAL = ["tos_versions", "tos_sections", "commission_forms", "commission_form_versions"];
  const FIELD_TYPES = ["text", "textarea", "select", "checkbox", "email", "url", "number", "date"];
  const RESERVED_IDS = ["form_version_id", "service_id", "tos_version_id", "tos_accepted", "answers", "website"];
  const SYSTEM_REQUIRED = ["name", "contact", "license", "character"];
  const SYSTEM_LABELS = { name: "Client name", contact: "Discord contact", license: "License preference",
    moodBpm: "Genre / mood / BPM", duration: "Duration / deliverables", character: "Creative brief",
    reference: "References", deadline: "Preferred deadline", budget: "Budget", extra: "Additional notes" };

  const data = () => window.__pvCmsData || {};
  const rows = (r) => (Array.isArray(data()[r]) ? data()[r] : []);
  const panel = () => q("#cmsPanel");
  const resource = () => (panel() ? panel().dataset.cmsResource || "" : "");
  const legalMode = () => Boolean(panel() && panel().dataset.cmsMode === "legal"
    && !panel().classList.contains("hidden"));
  const editorOpen = () => { const e = q("#cmsEditor"); return Boolean(e && !e.classList.contains("hidden")); };
  const dirty = () => Boolean(window.__pvCmsDirty);
  const fieldNode = (key) => q('#cmsEditorFields [data-cms-field="' + key + '"]');
  const fieldVal = (key) => { const n = fieldNode(key); return n ? n.value : ""; };
  const fmtDate = (v) => {
    if (!v) return "";
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? String(v).slice(0, 10)
      : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  };
  const serviceName = (id) => {
    if (!id) return "Global (all services)";
    const s = rows("services").find((r) => r.service_id === id);
    return s ? (s.name || id) : id;
  };
  const formName = (id) => {
    const f = rows("commission_forms").find((r) => r.form_id === id);
    return f ? (f.name || id) : (id || "Commission form");
  };
  const tosLabel = (r) => (r.title || "Terms of Service") + " v" + r.version_number;
  const formVerLabel = (r) => formName(r.form_id) + " v" + r.version_number;
  const sectionsOf = (tosId) => rows("tos_sections")
    .filter((s) => s.tos_version_id === tosId)
    .slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  const roleOf = (status) => status === "published" ? ["Live now", "live"]
    : status === "draft" ? ["Draft", "draft"]
    : status === "archived" ? ["Historical", "historical"] : [status || "Unknown", "other"];

  /* ---------- accessible confirm dialog (one at a time) ---------- */
  let dialogState = null;
  function closeDialog(value) {
    if (!dialogState) return;
    const { root, resolve, returnFocus } = dialogState;
    dialogState = null;
    root.remove();
    document.body.classList.remove("s8-dialog-open");
    if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
    resolve(value);
  }
  function confirmDialog(opts) {
    if (dialogState) closeDialog("cancel");
    return new Promise((resolve) => {
      const root = document.createElement("div");
      root.className = "s8-dialog-root";
      const extra = (opts.extraButtons || []).map((b) =>
        '<button type="button" class="btn alt" data-s8-dialog="' + esc(b.value) + '">' + esc(b.label) + "</button>").join("");
      root.innerHTML = '<div class="s8-dialog-scrim" data-s8-dialog="cancel"></div>'
        + '<div class="s8-dialog" role="alertdialog" aria-modal="true" aria-labelledby="s8DialogTitle" aria-describedby="s8DialogBody">'
        + '<h3 id="s8DialogTitle">' + esc(opts.title) + "</h3>"
        + '<div class="s8-dialog-body" id="s8DialogBody">' + opts.bodyHtml + "</div>"
        + '<div class="s8-dialog-actions">'
        + '<button type="button" class="btn alt" data-s8-dialog="cancel">' + esc(opts.cancelLabel || "Cancel") + "</button>"
        + extra
        + (opts.confirmLabel
          ? '<button type="button" class="btn' + (opts.danger ? " s8-btn-danger" : "") + '" data-s8-dialog="confirm"'
            + (opts.confirmDisabled ? " disabled" : "") + ">" + esc(opts.confirmLabel) + "</button>"
          : "")
        + "</div></div>";
      document.body.appendChild(root);
      document.body.classList.add("s8-dialog-open");
      dialogState = { root, resolve, returnFocus: document.activeElement };
      root.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-s8-dialog]");
        if (btn && !btn.disabled) closeDialog(btn.dataset.s8Dialog);
      });
      root.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { e.preventDefault(); closeDialog("cancel"); return; }
        if (e.key !== "Tab") return;
        const focusable = qa("button:not([disabled])", root);
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
      const start = q('button[data-s8-dialog="cancel"]', root) || q("button", root);
      if (start) start.focus();
    });
  }
  const listHtml = (items) => items.length
    ? "<ul>" + items.map((i) => "<li>" + i + "</li>").join("") + "</ul>" : "";

  /* ---------- validation mirrors (same rules publishVersion enforces) ---------- */
  function tosPublishProblems(record) {
    const problems = [];
    if (record.effective_at && Date.parse(record.effective_at) > Date.now()) {
      problems.push("This version has a future effective date (" + esc(fmtDate(record.effective_at))
        + "). Publish it when that date arrives, or clear the date in the draft first.");
    }
    const sections = sectionsOf(record.tos_version_id);
    if (!sections.length) problems.push("No sections yet — add at least one complete section before publishing.");
    const empty = sections.filter((s) => !String(s.content_markdown || "").trim());
    if (empty.length) problems.push(empty.length + " section(s) have no content: "
      + empty.map((s) => esc(s.heading || s.section_key)).join(", ") + ".");
    if (!String(record.agreement_text || "").trim()) problems.push("The acceptance statement is empty.");
    return problems;
  }
  function schemaProblems(fields, forPublish) {
    const problems = [], warnings = [];
    if (!Array.isArray(fields) || !fields.length) {
      problems.push("Add at least one form field.");
      return { problems, warnings };
    }
    const ids = new Set(), systems = new Map();
    fields.forEach((f, i) => {
      const at = "Field " + (i + 1) + (f && f.label ? " (" + f.label + ")" : "");
      if (!f || typeof f !== "object") { problems.push(at + ": not a valid field."); return; }
      if (!/^[a-z][a-zA-Z0-9_-]{0,39}$/.test(f.id || "")) problems.push(at + ': ID "' + (f.id || "") + '" is invalid (start with a lowercase letter; letters, numbers, - and _ only, max 40).');
      else if (RESERVED_IDS.includes(f.id)) problems.push(at + ': ID "' + f.id + '" is reserved and cannot be used.');
      else if (ids.has(f.id)) problems.push(at + ': duplicate ID "' + f.id + '" — answers would overwrite each other.');
      ids.add(f.id);
      if (!String(f.label || "").trim()) problems.push(at + ": question label is empty.");
      if (!FIELD_TYPES.includes(f.type)) problems.push(at + ': unsupported type "' + (f.type || "") + '".');
      if (f.required !== undefined && typeof f.required !== "boolean") problems.push(at + ": required flag must be true or false.");
      if (f.type === "select" && (!Array.isArray(f.options) || !f.options.length
        || f.options.some((o) => typeof o !== "string" || !o.trim()))) {
        problems.push(at + ": a select field needs at least one text option.");
      }
      if (f.minLength != null && f.maxLength != null && Number(f.minLength) > Number(f.maxLength)) {
        problems.push(at + ": minimum length is larger than maximum length.");
      }
      if (f.min != null && f.max != null && Number(f.min) > Number(f.max)) {
        problems.push(at + ": minimum value is larger than maximum value.");
      }
      if (f.system) {
        if (systems.has(f.system)) warnings.push(at + ': also connected to "' + (SYSTEM_LABELS[f.system] || f.system)
          + '" — two fields feeding one slot can confuse the brief.');
        systems.set(f.system, f.id);
      }
      const known = ["id", "label", "type", "required", "system", "placeholder", "help",
        "minLength", "maxLength", "min", "max", "options"];
      const extraKeys = Object.keys(f).filter((k) => !known.includes(k));
      if (extraKeys.length) warnings.push(at + ": extra technical keys kept as-is (" + extraKeys.join(", ")
        + "). The builder does not edit them; use Advanced JSON if you must change them.");
    });
    const missing = SYSTEM_REQUIRED.filter((k) => !systems.has(k));
    if (missing.length) {
      const msg = "Not connected yet: " + missing.map((k) => SYSTEM_LABELS[k]).join(", ")
        + ". A published form must include fields connected to Name, Contact, License and Creative brief.";
      (forPublish ? problems : warnings).push(msg);
    }
    return { problems, warnings };
  }

  /* ---------- Legal overview strip ---------- */
  function legalOverviewHtml() {
    const tos = rows("tos_versions"), forms = rows("commission_forms"), vers = rows("commission_form_versions");
    const liveTos = tos.filter((r) => r.status === "published");
    const draftTos = tos.filter((r) => r.status === "draft");
    const liveVers = vers.filter((r) => r.status === "published");
    const draftVers = vers.filter((r) => r.status === "draft");
    const tosLive = liveTos.length
      ? liveTos.map((r) => "<b>" + esc(tosLabel(r)) + "</b> · " + esc(serviceName(r.service_id))
          + (r.effective_at ? " · effective " + esc(fmtDate(r.effective_at)) : "")).join("<br>")
      : "No CMS Terms live — the public site shows no CMS Terms until a version is published.";
    const tosDraft = draftTos.length
      ? draftTos.map((r) => {
          const secs = sectionsOf(r.tos_version_id);
          const empty = secs.filter((s) => !String(s.content_markdown || "").trim()).length;
          return "<b>" + esc(tosLabel(r)) + "</b> · " + esc(serviceName(r.service_id)) + " · "
            + secs.length + " section(s)" + (empty ? ", " + empty + " empty" : "")
            + (secs.length && !empty ? " · ready to review" : " · not ready to publish");
        }).join("<br>")
      : "No draft. Use “New version” on a live version, or add a Terms version.";
    const formLive = liveVers.length
      ? liveVers.map((r) => "<b>" + esc(formVerLabel(r)) + "</b> · "
          + ((r.schema && r.schema.fields) || []).length + " field(s)"
          + (r.published_at ? " · published " + esc(fmtDate(r.published_at)) : "")).join("<br>")
      : "No CMS form live — the public site uses its built-in static commission form.";
    const formDraft = draftVers.length
      ? draftVers.map((r) => "<b>" + esc(formVerLabel(r)) + "</b> · "
          + ((r.schema && r.schema.fields) || []).length + " field(s)").join("<br>")
      : (forms.length ? "No draft version. Open a form and create a draft version."
                      : "No commission form yet. Add one, then create its first draft version.");
    const unsaved = dirty()
      ? '<span class="s8-pill" data-tone="draft">Unsaved changes in the editor</span> Save the draft before publishing — publish uses the saved version only.'
      : '<span class="s8-pill" data-tone="live">No unsaved changes</span>';
    return '<div class="s8-overview-head"><strong>What is live, what is draft</strong><span>' + unsaved + "</span></div>"
      + '<div class="s8-overview-grid">'
      + '<div class="s8-card"><span class="s8-card-label">Terms — live now</span><p>' + tosLive + "</p></div>"
      + '<div class="s8-card"><span class="s8-card-label">Terms — draft</span><p>' + tosDraft + "</p></div>"
      + '<div class="s8-card"><span class="s8-card-label">Commission form — live now</span><p>' + formLive + "</p></div>"
      + '<div class="s8-card"><span class="s8-card-label">Commission form — draft</span><p>' + formDraft + "</p></div>"
      + "</div>"
      + '<p class="s8-note">Saving a draft never makes anything public. <b>Publish</b> is the separate step that '
      + "makes a version live and archives the version it replaces. Old commissions keep the Terms and form "
      + "version they accepted — publishing never rewrites them.</p>"
      + '<details class="s8-advanced-note"><summary>Advanced — locking scope</summary>'
      + "<p>Published versions are locked in this admin UI. Server-side legal locking is a known separate "
      + "issue and is not enforced by this screen alone.</p></details>";
  }
  function syncLegalOverview() {
    const p = panel();
    let box = q("#s8LegalOverview");
    if (!legalMode()) { if (box) box.hidden = true; return; }
    if (!box) {
      box = document.createElement("section");
      box.id = "s8LegalOverview";
      box.className = "s8-overview";
      box.setAttribute("aria-label", "Legal and forms status");
      const layout = q(".cms-layout", p);
      if (layout) layout.before(box); else p.appendChild(box);
    }
    box.hidden = false;
    const html = legalOverviewHtml();
    if (box.dataset.sig !== html) { box.dataset.sig = html; box.innerHTML = html; }
  }

  /* ---------- record list role badges ---------- */
  function recordRole(res, record) {
    if (res === "tos_versions" || res === "commission_form_versions") return roleOf(record.status);
    if (res === "tos_sections") {
      const parent = rows("tos_versions").find((r) => r.tos_version_id === record.tos_version_id);
      return parent ? roleOf(parent.status) : ["Unlinked", "other"];
    }
    if (res === "commission_forms") {
      const live = rows("commission_form_versions")
        .find((r) => r.form_id === record.form_id && r.status === "published");
      if (!record.is_active) return ["Inactive form", "historical"];
      return live ? ["Live v" + live.version_number, "live"] : ["Active · no live version", "draft"];
    }
    return null;
  }
  function annotateRecords() {
    if (!legalMode()) return;
    const res = resource();
    if (!LEGAL.includes(res)) return;
    qa("#cmsRecords [data-cms-record-index]").forEach((wrap) => {
      const record = rows(res)[Number(wrap.dataset.cmsRecordIndex)];
      if (!record) return;
      const role = recordRole(res, record);
      const topline = q(".cms-record-topline", wrap);
      if (role && topline) {
        let pill = q(":scope > .s8-pill", topline);
        if (!pill) { pill = document.createElement("span"); pill.className = "s8-pill"; topline.appendChild(pill); }
        if (pill.textContent !== role[0]) pill.textContent = role[0];
        if (pill.dataset.tone !== role[1]) pill.dataset.tone = role[1];
      }
      const publish = q("[data-cms-publish]", wrap);
      if (publish) {
        publish.classList.add("s8-publish-btn");
        const label = "Publish " + (res === "tos_versions" ? tosLabel(record) : formVerLabel(record)) + "…";
        if (publish.getAttribute("aria-label") !== label) publish.setAttribute("aria-label", label);
      }
      const edit = q("[data-cms-edit]", wrap);
      if (edit && edit.disabled) {
        const why = "Locked: published versions cannot be edited. Create a new draft version instead.";
        if (edit.title !== why) edit.title = why;
        if (edit.textContent.trim() === "Edit") edit.textContent = "Locked";
      }
      const archive = q("[data-cms-archive]", wrap);
      if (archive && record.status === "published") archive.classList.add("s8-archive-live");
    });
  }

  /* ---------- editor context banner + save label ---------- */
  function editingRecord() {
    const res = resource();
    const meta = q("#cmsEditorMeta");
    const text = meta ? meta.textContent : "";
    const keyByRes = { tos_versions: "tos_version_id", tos_sections: "tos_section_id",
      commission_forms: "form_id", commission_form_versions: "form_version_id" };
    const key = keyByRes[res];
    if (!key) return null;
    const match = text.match(new RegExp(key + ":\\s*([^·]+)"));
    if (!match) return null;
    return rows(res).find((r) => String(r[key]) === match[1].trim()) || null;
  }
  function editorContextHtml() {
    const res = resource();
    const record = editingRecord();
    const unsaved = dirty() ? '<span class="s8-pill" data-tone="draft">Unsaved changes</span>'
      : '<span class="s8-pill" data-tone="live">Saved</span>';
    let main = "", sub = "";
    if (res === "tos_versions") {
      const live = rows("tos_versions").find((r) => r.status === "published"
        && (r.service_id || null) === ((record && record.service_id) || null));
      main = record ? "Editing " + tosLabel(record) + " — " + roleOf(record.status)[0]
        : "New Terms version — starts as a draft";
      sub = "Live now for this scope: " + (live ? tosLabel(live) : "none")
        + ". “Save draft” below only saves; publishing is the separate Publish action in the list.";
    } else if (res === "tos_sections") {
      const parentId = fieldVal("tos_version_id");
      const parent = rows("tos_versions").find((r) => String(r.tos_version_id) === String(parentId));
      main = (record ? "Editing section “" + (record.heading || record.section_key) + "”" : "New section")
        + (parent ? " in " + tosLabel(parent) + " (" + roleOf(parent.status)[0] + ")" : "");
      sub = parent && parent.status !== "draft"
        ? "This Terms version is not a draft, so its sections are locked here. Create a new draft version to change wording."
        : "Sections belong to a draft Terms version. Nothing is public until that version is published.";
    } else if (res === "commission_forms") {
      const live = record && rows("commission_form_versions")
        .find((r) => r.form_id === record.form_id && r.status === "published");
      const drafts = record ? rows("commission_form_versions")
        .filter((r) => r.form_id === record.form_id && r.status === "draft").length : 0;
      main = record ? "Editing form “" + (record.name || record.form_id) + "” — "
          + (record.is_active ? "active" : "inactive")
        : "New commission form";
      sub = "Live version: " + (live ? "v" + live.version_number : "none (static form is used)")
        + " · Draft versions: " + drafts + ". Fields are edited inside a version, below.";
    } else if (res === "commission_form_versions") {
      const live = record && rows("commission_form_versions").find((r) => r.status === "published"
        && r.form_id === record.form_id);
      main = record ? "Editing " + formVerLabel(record) + " — " + roleOf(record.status)[0]
        : "New form version — starts as a draft";
      sub = "Live now for this form: " + (live ? "v" + live.version_number : "none (static form is used)")
        + ". “Save draft” below only saves; publishing is the separate Publish action in the list.";
    }
    if (!main) return "";
    return '<div class="s8-context-main"><strong>' + esc(main) + "</strong>" + unsaved + "</div>"
      + '<p class="s8-note">' + esc(sub) + "</p>";
  }
  function syncEditorContext() {
    const host = q("#cmsEditorFields");
    if (!host) return;
    let box = q(":scope > #s8EditorContext", host);
    if (!legalMode() || !LEGAL.includes(resource()) || !editorOpen()) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement("div");
      box.id = "s8EditorContext";
      box.className = "s8-context cms-field-wide";
      host.prepend(box);
    }
    const html = editorContextHtml();
    if (box.dataset.sig !== html) { box.dataset.sig = html; box.innerHTML = html; }
    const save = q("#cmsSaveRecord");
    if (save && !/Saving/.test(save.textContent)) {
      const res = resource();
      const status = fieldVal("status");
      const label = (res === "tos_versions" || res === "commission_form_versions")
        ? (status === "draft" || !status ? "Save draft" : "Save version")
        : res === "tos_sections" ? "Save section"
        : res === "commission_forms" ? "Save form" : save.textContent;
      if (save.textContent !== label) save.textContent = label;
      save.classList.add("s8-save-draft");
    }
    const actions = q(".cms-editor-actions");
    if (actions) actions.classList.add("s8-sticky-actions");
  }

  /* ---------- Terms section preview (markdown-lite, escaped) ---------- */
  function markdownLite(text) {
    const lines = String(text || "").split(/\r?\n/);
    let html = "", inList = false;
    const inline = (s) => esc(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
    for (const line of lines) {
      const t = line.trim();
      if (/^-\s+/.test(t)) {
        if (!inList) { html += "<ul>"; inList = true; }
        html += "<li>" + inline(t.replace(/^-\s+/, "")) + "</li>";
        continue;
      }
      if (inList) { html += "</ul>"; inList = false; }
      if (!t) continue;
      if (/^#{1,3}\s+/.test(t)) html += "<h5>" + inline(t.replace(/^#{1,3}\s+/, "")) + "</h5>";
      else html += "<p>" + inline(t) + "</p>";
    }
    if (inList) html += "</ul>";
    return html || '<p class="s8-note">Nothing to preview yet.</p>';
  }
  function syncTermsPreview() {
    const host = q("#cmsEditorFields");
    if (!host) return;
    let box = q(":scope > #s8TermsPreview", host);
    const res = resource();
    if (!legalMode() || !editorOpen() || (res !== "tos_sections" && res !== "tos_versions")) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement("details");
      box.id = "s8TermsPreview";
      box.className = "s8-preview cms-field-wide";
      box.innerHTML = "<summary>Preview — how clients will read it</summary><div class=\"s8-preview-body\"></div>";
      host.appendChild(box);
    }
    let html;
    if (res === "tos_sections") {
      html = "<h4>" + esc(fieldVal("heading") || "Section heading") + "</h4>"
        + markdownLite((fieldNode("content_markdown") || {}).value || "")
        + '<p class="s8-note">Preview of this section only, including unsaved edits.</p>';
    } else {
      const record = editingRecord();
      const secs = record ? sectionsOf(record.tos_version_id) : [];
      html = "<h4>" + esc(fieldVal("title") || "Terms of Service")
        + (fieldVal("version_number") ? " · v" + esc(fieldVal("version_number")) : "") + "</h4>"
        + (secs.length ? secs.map((s) => "<h5>" + esc(s.heading || s.section_key) + "</h5>"
            + markdownLite(s.content_markdown)).join("")
          : '<p class="s8-note">No saved sections yet.</p>')
        + '<p class="s8-note">Acceptance statement: “' + esc(fieldVal("agreement_text")) + "”</p>"
        + '<p class="s8-note">Sections shown are the saved ones; unsaved section edits are not included.</p>';
    }
    const body = q(".s8-preview-body", box);
    if (body && body.dataset.sig !== html) { body.dataset.sig = html; body.innerHTML = html; }
  }

  /* ---------- form builder: summary, collapse, preview, validation ---------- */
  const expandedFields = new Set();
  let previewOpen = false;
  let rawJsonEdited = false;
  let focusIntent = null;
  function builderHost() { return q("#cmsEditorFields .cms-form-builder"); }
  function currentFields() {
    const raw = fieldNode("schema");
    if (!raw) return { fields: [], error: "Form fields are not loaded." };
    try {
      const parsed = JSON.parse(raw.value || "{}");
      return { fields: Array.isArray(parsed.fields) ? parsed.fields : [], error: "" };
    } catch (e) {
      return { fields: [], error: "The advanced form JSON is invalid: " + e.message };
    }
  }
  function fieldSummary(f) {
    const bits = [f.type || "text", f.required ? "Required" : "Optional"];
    if (f.system) bits.push("→ " + (SYSTEM_LABELS[f.system] || f.system));
    if (f.type === "select" && Array.isArray(f.options)) bits.push(f.options.length + " option(s)");
    if (f.help) bits.push("helper text");
    return bits.join(" · ");
  }
  function previewFieldHtml(f, i) {
    const id = "s8-preview-" + i;
    const req = f.required ? ' <span class="s8-req" aria-hidden="true">*</span>' : "";
    const help = f.help ? '<small class="s8-help" id="' + id + '-help">' + esc(f.help) + "</small>" : "";
    const described = f.help ? ' aria-describedby="' + id + '-help"' : "";
    const ph = f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : "";
    const len = (f.minLength != null ? ' minlength="' + esc(f.minLength) + '"' : "")
      + (f.maxLength != null ? ' maxlength="' + esc(f.maxLength) + '"' : "");
    let control;
    if (f.type === "textarea") control = '<textarea id="' + id + '" rows="3"' + ph + len + described + (f.required ? " required" : "") + "></textarea>";
    else if (f.type === "select") control = '<select id="' + id + '"' + described + (f.required ? " required" : "") + '><option value="">Choose…</option>'
      + (f.options || []).map((o) => "<option>" + esc(o) + "</option>").join("") + "</select>";
    else if (f.type === "checkbox") control = '<label class="s8-preview-check"><input type="checkbox" id="' + id + '"'
      + (f.required ? " required" : "") + "> " + esc(f.label || f.id) + req + "</label>";
    else {
      const type = FIELD_TYPES.includes(f.type) ? f.type : "text";
      const range = f.type === "number"
        ? (f.min != null ? ' min="' + esc(f.min) + '"' : "") + (f.max != null ? ' max="' + esc(f.max) + '"' : "") : "";
      control = '<input type="' + type + '" id="' + id + '"' + ph + len + range + described + (f.required ? " required" : "") + ">";
    }
    if (f.type === "checkbox") return '<div class="s8-preview-field">' + control + help + "</div>";
    return '<div class="s8-preview-field"><label for="' + id + '">' + esc(f.label || f.id || "Field") + req
      + (f.required ? "" : ' <span class="s8-optional">(optional)</span>') + "</label>" + control + help + "</div>";
  }
  function syncBuilder() {
    const host = builderHost();
    if (!host || resource() !== "commission_form_versions") return;
    const { fields, error } = currentFields();
    const list = q(".cms-form-builder-list", host);
    const add = q(".cms-form-builder-add", host);
    const advanced = q(".cms-form-builder-advanced", host);
    if (advanced) {
      const summary = q("summary", advanced);
      if (summary && summary.textContent !== "Advanced — raw JSON (technical)") {
        summary.textContent = "Advanced — raw JSON (technical)";
      }
      let note = q(":scope > .s8-raw-note", advanced);
      if (!note) {
        note = document.createElement("p");
        note.className = "s8-note s8-raw-note";
        summary.after(note);
      }
      const noteText = rawJsonEdited
        ? "You edited the raw JSON. Press “Load JSON into builder” to apply it — editing builder fields first will overwrite these raw edits."
        : "Raw edits are not applied until you press “Load JSON into builder”. The builder above is the normal way to edit fields.";
      if (note.textContent !== noteText) note.textContent = noteText;
      note.classList.toggle("s8-note-warn", rawJsonEdited);
    }
    let tools = q(":scope > .s8-builder-tools", host);
    if (!tools && list) {
      tools = document.createElement("div");
      tools.className = "s8-builder-tools";
      tools.innerHTML = '<button type="button" class="btn alt" data-s8-preview-toggle aria-expanded="false">Preview form</button>'
        + '<button type="button" class="btn alt" data-s8-expand-all>Expand all</button>'
        + '<button type="button" class="btn alt" data-s8-collapse-all>Collapse all</button>'
        + '<span class="s8-builder-count" role="status"></span>';
      list.before(tools);
    }
    if (tools) {
      const count = q(".s8-builder-count", tools);
      const text = fields.length + " field(s) · " + fields.filter((f) => f.required).length + " required";
      if (count && count.textContent !== text) count.textContent = text;
      const toggle = q("[data-s8-preview-toggle]", tools);
      if (toggle) {
        toggle.setAttribute("aria-expanded", String(previewOpen));
        const label = previewOpen ? "Hide preview" : "Preview form";
        if (toggle.textContent !== label) toggle.textContent = label;
      }
    }
    /* per-item summary + collapse */
    qa(".cms-form-builder-item", host).forEach((item, i) => {
      const f = fields[i] || {};
      const key = f.id || ("index-" + i);
      item.dataset.s8Key = key;
      const head = q(".cms-form-builder-item-head", item);
      const grid = q(".cms-form-builder-grid", item);
      if (!head || !grid) return;
      let sum = q(":scope > .s8-field-summary", head);
      if (!sum) {
        sum = document.createElement("span");
        sum.className = "s8-field-summary";
        const title = q("strong", head);
        if (title) title.after(sum); else head.prepend(sum);
      }
      const sumText = (f.label || "Untitled field") + " — " + fieldSummary(f);
      if (sum.textContent !== sumText) sum.textContent = sumText;
      let toggle = q(":scope > .s8-collapse-toggle", head);
      if (!toggle) {
        toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "btn alt s8-collapse-toggle";
        head.appendChild(toggle);
      }
      const expanded = expandedFields.has(key) || (expandedFields.size === 0 && i === 0);
      item.classList.toggle("s8-collapsed", !expanded);
      toggle.setAttribute("aria-expanded", String(expanded));
      const tLabel = expanded ? "Collapse" : "Expand";
      if (toggle.textContent !== tLabel) toggle.textContent = tLabel;
      toggle.setAttribute("aria-label", tLabel + " field " + (f.label || i + 1));
      qa(".cms-form-builder-item-actions button", item).forEach((btn) => {
        const t = btn.textContent.trim();
        const name = f.label || ("field " + (i + 1));
        if (t === "↑") btn.setAttribute("aria-label", "Move " + name + " up");
        if (t === "↓") btn.setAttribute("aria-label", "Move " + name + " down");
        if (t === "Remove") btn.setAttribute("aria-label", "Remove " + name);
      });
    });
    /* validation panel */
    let validation = q(":scope > .s8-validation", host);
    if (!validation && add) {
      validation = document.createElement("div");
      validation.className = "s8-validation";
      validation.setAttribute("aria-live", "polite");
      add.after(validation);
    }
    if (validation) {
      const { problems, warnings } = error
        ? { problems: [error], warnings: [] } : schemaProblems(fields, false);
      const html = problems.length || warnings.length
        ? "<strong>" + (problems.length ? problems.length + " problem(s) to fix before publishing"
            : "Ready to publish check: no blocking problems") + "</strong>"
          + listHtml(problems.map(esc))
          + (warnings.length ? '<p class="s8-note">Warnings (draft can still be saved):</p>' + listHtml(warnings.map(esc)) : "")
          + '<p class="s8-note">A draft can be saved with problems; publishing is blocked until blocking problems are fixed.</p>'
        : '<strong class="s8-ok">No field problems found.</strong><p class="s8-note">Publish still asks for confirmation first.</p>';
      if (validation.dataset.sig !== html) { validation.dataset.sig = html; validation.innerHTML = html; }
      validation.classList.toggle("has-problems", problems.length > 0);
    }
    /* preview panel */
    let preview = q(":scope > .s8-form-preview", host);
    if (!preview && validation) {
      preview = document.createElement("section");
      preview.className = "s8-form-preview";
      preview.setAttribute("aria-label", "Form preview");
      validation.after(preview);
    }
    if (preview) {
      preview.hidden = !previewOpen;
      if (previewOpen) {
        const html = "<h4>Preview — what clients will see</h4>"
          + (error ? '<p class="s8-note s8-note-warn">' + esc(error) + "</p>"
            : fields.length ? fields.map(previewFieldHtml).join("")
            : '<p class="s8-note">No fields yet.</p>')
          + '<div class="s8-preview-actions"><button type="button" class="btn alt" data-s8-check-preview>Check required fields</button>'
          + '<span class="s8-preview-result" role="status"></span></div>'
          + '<p class="s8-note">Preview only — nothing is sent or saved from here. '
          + "Conditional show/hide rules are not part of the existing form schema, so every field is shown.</p>";
        /* keep typed preview values across re-renders when structure is same */
        const sig = fields.map((f) => [f.id, f.label, f.type, f.required, (f.options || []).join("|")].join(":")).join(";");
        if (preview.dataset.sig !== sig || preview.dataset.err !== error) {
          preview.dataset.sig = sig; preview.dataset.err = error;
          preview.innerHTML = html;
        }
      }
    }
    if (focusIntent) {
      const intent = focusIntent;
      focusIntent = null;
      requestAnimationFrame(() => {
        const items = qa(".cms-form-builder-item", host);
        const item = items[intent.index];
        if (!item) return;
        if (intent.action === "label") {
          const inputs = qa(".cms-form-builder-grid input", item);
          if (inputs[1]) { inputs[1].focus(); inputs[1].select(); }
        } else {
          const btn = qa(".cms-form-builder-item-actions button", item)
            .find((b) => b.textContent.trim() === intent.action);
          if (btn && !btn.disabled) btn.focus();
        }
      });
    }
  }

  /* ---------- Settings hub ---------- */
  function settingsData() {
    try { return typeof settings !== "undefined" && settings ? settings : {}; } catch (e) { return {}; }
  }
  function hubCard(title, summary, action, label) {
    return '<div class="s8-card s8-hub-card"><span class="s8-card-label">' + esc(title) + "</span>"
      + "<p>" + summary + "</p>"
      + '<button type="button" class="btn alt" data-s8-go="' + esc(action) + '">' + esc(label) + "</button></div>";
  }
  function settingsHubHtml() {
    const s = settingsData();
    const cs = s.commission_status || {};
    const identity = s.site_identity || {};
    const links = s.studio_links || {};
    const custom = Array.isArray(links.custom_links) ? links.custom_links.length : 0;
    const player = s.audio_player || {};
    const freebies = Array.isArray(s.freebies) ? s.freebies.length : 0;
    const liveTos = rows("tos_versions").filter((r) => r.status === "published");
    const liveForm = rows("commission_form_versions").filter((r) => r.status === "published");
    const theme = document.documentElement.dataset.theme === "light" ? "Light" : "Dark";
    return '<div class="site-head"><div><span class="site-eyebrow">Settings</span><h2>Settings</h2>'
      + "<p>Each setting lives on the page that owns it — these are shortcuts, not copies. "
      + "Nothing here changes until you save on that page.</p></div>"
      + '<span class="site-phase-label">Shortcuts · save per page</span></div>'
      + '<h3 class="s8-hub-group">Website</h3><div class="s8-overview-grid">'
      + hubCard("Availability", "<b>" + esc(cs.status || "Open") + "</b>"
          + (cs.batch ? " · " + esc(cs.batch) : "") + (cs.slots ? " · " + esc(cs.slots) : "")
          + "<br>Public commission status, batch and slots.", "status", "Open Availability")
      + hubCard("Site identity", (identity.brand_name ? "<b>" + esc(identity.brand_name) + "</b><br>" : "")
          + "Brand, headings, descriptions and icons visitors see.", "identity", "Open Site Identity")
      + hubCard("Studio links", "Discord, VGen, email, X and " + custom + " custom link(s) in the public Contact menu.",
          "links", "Open Studio Links")
      + hubCard("Legal & Forms", "Terms live: " + (liveTos.length ? liveTos.map((r) => esc(tosLabel(r))).join(", ") : "none")
          + "<br>Form live: " + (liveForm.length ? liveForm.map((r) => esc(formVerLabel(r))).join(", ") : "none (static form)")
          + "<br>Drafts and publishing live there.", "legal", "Open Legal & Forms")
      + "</div>"
      + '<h3 class="s8-hub-group">Content</h3><div class="s8-overview-grid">'
      + hubCard("Services", rows("services").length + " service(s) with prices, packages and add-ons.",
          "services", "Open Services")
      + hubCard("Portfolio & producers", rows("works").length + " work(s), " + rows("producers").length + " producer(s).",
          "portfolio", "Open Portfolio")
      + hubCard("Freebies", freebies + " free release(s) in the library.", "freebies", "Open Freebies")
      + hubCard("Audio player", "Bottom player is " + (player.enabled === false ? "<b>hidden</b>" : "<b>shown</b>")
          + ". Shuffle pool comes from Works (BGM) and Freebies.", "audio", "Open Audio Player")
      + hubCard("Media library", "Covers, portraits, icons and audio your content points at.", "media", "Open Media Library")
      + "</div>"
      + '<h3 class="s8-hub-group">Data</h3><div class="s8-overview-grid">'
      + '<div class="s8-card s8-hub-card"><span class="s8-card-label">Export commissions (CSV)</span>'
      + "<p>The existing export: commissions matching the current Commissions filters, as "
      + "<b>perivelle-commissions.csv</b>. It contains client contact details, notes and form answers — "
      + "store the file carefully.</p>"
      + '<button type="button" class="btn alt" data-s8-export-csv>Export CSV…</button>'
      + '<p class="s8-note">JSON export is not available yet — it needs a privacy review first. '
      + "There is no import or external backup here.</p></div>"
      + "</div>"
      + '<h3 class="s8-hub-group">This browser & account</h3><div class="s8-overview-grid">'
      + '<div class="s8-card s8-hub-card"><span class="s8-card-label">Appearance</span>'
      + "<p>Admin theme in this browser: <b>" + theme + "</b>. Stored only in this browser.</p>"
      + '<button type="button" class="btn alt" data-s8-theme>Switch to ' + (theme === "Light" ? "dark" : "light") + " theme</button></div>"
      + '<div class="s8-card s8-hub-card"><span class="s8-card-label">Account</span>'
      + "<p>Signed in to the private studio workspace. Sign-in is password-only.</p>"
      + '<button type="button" class="btn alt" data-s8-signout>Sign out</button></div>'
      + "</div>"
      + '<details class="s8-advanced-note s8-hub-advanced"><summary>Advanced — legacy & stored-only</summary>'
      + "<p>Stored-only links (Portfolio / YouTube URLs) are edited inside Studio Links and are not shown "
      + "publicly. The old bottom-player track list (deprecated) is edited inside Audio Player under "
      + "“Advanced / Legacy”. Older stored setting keys (service prices, portfolio videos/categories, "
      + "featured portfolio, studio producers) have no editor in this admin and are not changed from here.</p>"
      + '<div class="s8-hub-advanced-actions">'
      + '<button type="button" class="btn alt" data-s8-go="links">Stored-only links</button>'
      + '<button type="button" class="btn alt" data-s8-go="audio">Legacy track list</button>'
      + "</div></details>";
  }
  function syncSettingsHub() {
    const content = q("#dashboard .content");
    if (!content) return;
    let hub = q("#s8SettingsPanel");
    if (!hub) {
      hub = document.createElement("section");
      hub.id = "s8SettingsPanel";
      hub.className = "panel s8-settings";
      hub.hidden = true;
      content.appendChild(hub);
    }
    const onSettings = (location.hash || "").toLowerCase() === "#settings"
      && !q("#dashboard").classList.contains("hidden");
    if (onSettings) {
      const html = settingsHubHtml();
      if (hub.dataset.sig !== html) { hub.dataset.sig = html; hub.innerHTML = html; }
      hub.hidden = false;
      const statusPanel = q("#commissionStatusPanel");
      if (statusPanel && !statusPanel.classList.contains("hidden")) statusPanel.classList.add("hidden");
    } else if (!hub.hidden) {
      hub.hidden = true;
    }
  }

  /* ---------- publish / archive / save guards ---------- */
  let bypassClick = null;
  function redispatch(btn) {
    bypassClick = btn;
    btn.click();
    bypassClick = null;
  }
  async function guardPublish(btn) {
    const res = resource();
    const record = rows(res)[Number(btn.dataset.cmsPublish)];
    if (!record) { redispatch(btn); return; }
    const isTos = res === "tos_versions";
    const label = isTos ? tosLabel(record) : formVerLabel(record);
    const scope = isTos ? (r) => (r.service_id || null) === (record.service_id || null)
      : (r) => r.form_id === record.form_id;
    const current = rows(res).find((r) => r.status === "published" && scope(r));
    const problems = isTos ? tosPublishProblems(record)
      : schemaProblems((record.schema && record.schema.fields) || [], true).problems;
    const impact = [
      "<b>" + esc(label) + "</b> becomes the live " + (isTos
        ? "Terms for " + esc(serviceName(record.service_id)) + "."
        : "commission form; new requests will answer its fields."),
      current
        ? "The current live version (<b>" + esc(isTos ? tosLabel(current) : formVerLabel(current))
          + "</b>) is archived — kept as history, no longer live."
        : "There is no live version yet, so nothing is archived.",
      "This version becomes locked. Further changes need a new draft version.",
      "Old commissions keep the version they accepted — their acceptance record does not change.",
    ];
    if (dirty()) impact.push("<b>Unsaved editor changes are not included</b> — publish uses the saved draft. "
      + "Cancel and save the draft first if those edits should go live.");
    const body = (problems.length
      ? '<p class="s8-note s8-note-warn"><b>Not ready to publish:</b></p>' + listHtml(problems.map(esc))
        + "<p>Fix these in the draft, save it, then publish.</p>"
      : "<p>Publish this version now?</p>" + listHtml(impact));
    const choice = await confirmDialog({
      title: problems.length ? "Cannot publish yet" : "Publish " + label + "?",
      bodyHtml: body,
      cancelLabel: problems.length ? "Back to editing" : "Cancel — keep draft",
      confirmLabel: problems.length ? "" : "Publish now",
    });
    if (choice === "confirm" && !problems.length) redispatch(btn);
    else if (document.contains(btn)) btn.focus();
  }
  async function guardArchive(btn) {
    const res = resource();
    const record = rows(res)[Number(btn.dataset.cmsArchive)];
    if (!record || record.status !== "published") { redispatch(btn); return; }
    const isTos = res === "tos_versions";
    const label = isTos ? tosLabel(record) : formVerLabel(record);
    const choice = await confirmDialog({
      title: "Archive the live version?",
      bodyHtml: "<p><b>" + esc(label) + "</b> is live now. Archiving it means "
        + (isTos ? "no CMS Terms are shown for this scope until another version is published."
          : "the public site falls back to its built-in static form until another version is published.")
        + "</p><p>The record stays in the database as history, and old commissions keep their acceptance record.</p>",
      cancelLabel: "Cancel — keep it live",
      confirmLabel: "Archive live version",
      danger: true,
    });
    if (choice === "confirm") redispatch(btn);
  }
  async function guardSave(btn) {
    const res = resource();
    const record = editingRecord();
    const status = fieldVal("status");
    if (res === "tos_sections") {
      const parent = rows("tos_versions").find((r) => String(r.tos_version_id) === String(fieldVal("tos_version_id")));
      if (parent && parent.status !== "draft") {
        await confirmDialog({
          title: "This Terms version is locked",
          bodyHtml: "<p>" + esc(tosLabel(parent)) + " is " + esc(roleOf(parent.status)[0].toLowerCase())
            + ", so its sections cannot be changed here. Create a new draft version from the Terms list, "
            + "edit its sections, then publish.</p>"
            + '<p class="s8-note">Locking here is admin-UI enforcement; server-side legal locking is a known separate issue.</p>',
          cancelLabel: "Back to editing",
        });
        return;
      }
      redispatch(btn);
      return;
    }
    if (res !== "tos_versions" && res !== "commission_form_versions") { redispatch(btn); return; }
    if (record && record.status === "published") {
      await confirmDialog({
        title: "Published versions are locked",
        bodyHtml: "<p>This version is live and cannot be edited or re-saved here. "
          + "Use “New version” in the list to create an editable draft copy.</p>",
        cancelLabel: "Back",
      });
      return;
    }
    if (status === "published") {
      const choice = await confirmDialog({
        title: "Save draft or publish?",
        bodyHtml: "<p>Choosing “Published” in the status field would skip the publish step "
          + "(archiving the current live version and stamping the publish date).</p>"
          + "<p>Save this as a draft instead, then use the <b>Publish</b> action in the list — "
          + "it asks for confirmation and names what changes.</p>",
        cancelLabel: "Cancel",
        extraButtons: [{ value: "draft", label: "Save as draft instead" }],
      });
      if (choice === "draft") {
        const node = fieldNode("status");
        if (node) { node.value = "draft"; node.dispatchEvent(new Event("change", { bubbles: true })); }
        redispatch(btn);
      }
      return;
    }
    if (status === "archived" && record && record.status === "draft") {
      const choice = await confirmDialog({
        title: "Archive this draft?",
        bodyHtml: "<p>Saving with status “Archived” takes this draft out of the editing flow. "
          + "It stays in the database as history and never goes live.</p>",
        cancelLabel: "Cancel — keep editing",
        confirmLabel: "Save as archived",
      });
      if (choice === "confirm") redispatch(btn);
      return;
    }
    if (res === "commission_form_versions") {
      const { fields, error } = currentFields();
      const { problems } = error ? { problems: [error] } : schemaProblems(fields, false);
      const integrity = problems.filter((p) => /duplicate ID|reserved|invalid|JSON/.test(p));
      if (integrity.length) {
        const choice = await confirmDialog({
          title: "Save draft with field problems?",
          bodyHtml: "<p>These problems would break or confuse client answers if published:</p>"
            + listHtml(integrity.map(esc))
            + "<p>You can still save the draft and fix them before publishing. Nothing goes public.</p>",
          cancelLabel: "Back to fixing",
          confirmLabel: "Save draft anyway",
        });
        if (choice !== "confirm") return;
      }
    }
    redispatch(btn);
  }

  /* ---------- wiring ---------- */
  document.addEventListener("click", (e) => {
    const btn = e.target.closest ? e.target.closest("button") : null;
    if (btn && bypassClick === btn) return;
    if (btn && btn.matches("[data-cms-publish]") && legalMode()) {
      e.preventDefault(); e.stopPropagation();
      guardPublish(btn);
      return;
    }
    if (btn && btn.matches("[data-cms-archive]") && legalMode()) {
      const record = rows(resource())[Number(btn.dataset.cmsArchive)];
      if (record && record.status === "published") {
        e.preventDefault(); e.stopPropagation();
        guardArchive(btn);
        return;
      }
    }
    if (btn && btn.id === "cmsSaveRecord" && legalMode() && LEGAL.includes(resource())) {
      e.preventDefault(); e.stopPropagation();
      guardSave(btn);
      return;
    }
    /* form builder actions */
    const host = builderHost();
    if (btn && host && host.contains(btn)) {
      const item = btn.closest(".cms-form-builder-item");
      const items = qa(".cms-form-builder-item", host);
      const index = item ? items.indexOf(item) : -1;
      const text = btn.textContent.trim();
      if (btn.matches("[data-s8-preview-toggle]")) {
        previewOpen = !previewOpen;
        syncBuilder();
        return;
      }
      if (btn.matches("[data-s8-expand-all]") || btn.matches("[data-s8-collapse-all]")) {
        expandedFields.clear();
        if (btn.matches("[data-s8-expand-all]")) {
          currentFields().fields.forEach((f, i) => expandedFields.add(f.id || ("index-" + i)));
        } else if (currentFields().fields[0]) {
          expandedFields.add("__none__");
        }
        syncBuilder();
        return;
      }
      if (btn.matches(".s8-collapse-toggle") && item) {
        const key = item.dataset.s8Key;
        if (expandedFields.size === 0 && currentFields().fields[0]) {
          expandedFields.add(currentFields().fields[0].id || "index-0");
        }
        if (expandedFields.has(key)) expandedFields.delete(key);
        else { expandedFields.add(key); expandedFields.delete("__none__"); }
        syncBuilder();
        const fresh = qa(".cms-form-builder-item", host)[index];
        const toggle = fresh && q(".s8-collapse-toggle", fresh);
        if (toggle) toggle.focus();
        return;
      }
      if (btn.matches("[data-s8-check-preview]")) {
        const preview = q(".s8-form-preview", host);
        const result = q(".s8-preview-result", host);
        const invalid = qa("input,select,textarea", preview).filter((n) => !n.checkValidity());
        if (result) result.textContent = invalid.length
          ? invalid.length + " required/invalid field(s) in the preview — first one highlighted."
          : "All required preview fields pass.";
        if (invalid[0]) invalid[0].focus();
        return;
      }
      if (text === "Remove" && item) {
        e.preventDefault(); e.stopPropagation();
        const f = currentFields().fields[index] || {};
        confirmDialog({
          title: "Remove this field?",
          bodyHtml: "<p>Remove <b>" + esc(f.label || f.id || "this field") + "</b> from the draft form?</p>"
            + "<p>Answers already submitted keep their saved snapshot — only future submissions lose this question. "
            + "This takes effect when you save the draft.</p>",
          cancelLabel: "Keep field",
          confirmLabel: "Remove field",
          danger: true,
        }).then((choice) => {
          if (choice !== "confirm") return;
          focusIntent = { action: "Remove", index: Math.max(0, index - 1) };
          redispatch(btn);
          markBuilderDirty();
        });
        return;
      }
      if ((text === "↑" || text === "↓") && item) {
        focusIntent = { action: text, index: text === "↑" ? index - 1 : index + 1 };
        setTimeout(markBuilderDirty, 0);
        return; /* existing reorder handler runs */
      }
      if (btn.matches(".cms-form-builder-add")) {
        setTimeout(() => {
          const fields = currentFields().fields;
          const last = fields[fields.length - 1];
          if (last) { expandedFields.add(last.id); expandedFields.delete("__none__"); }
          focusIntent = { action: "label", index: fields.length - 1 };
          markBuilderDirty();
          syncBuilder();
        }, 0);
        return;
      }
      if (btn.matches(".cms-form-builder-reload")) {
        setTimeout(() => { rawJsonEdited = false; markBuilderDirty(); syncBuilder(); }, 0);
        return;
      }
    }
    /* settings hub actions */
    const go = e.target.closest ? e.target.closest("[data-s8-go]") : null;
    if (go) {
      const target = go.dataset.s8Go;
      if (target === "legal") location.hash = "legal";
      else if (target === "services" || target === "portfolio") {
        location.hash = "cms";
        setTimeout(() => {
          const navBtn = q('#cmsResourceNav [data-cms-resource="'
            + (target === "services" ? "services" : "works") + '"]');
          if (navBtn && !navBtn.hidden) navBtn.click();
        }, 80);
      } else location.hash = target;
      return;
    }
    if (e.target.closest && e.target.closest("[data-s8-theme]")) {
      const toggle = q("#themeToggle");
      if (toggle) toggle.click();
      setTimeout(syncSettingsHub, 0);
      return;
    }
    if (e.target.closest && e.target.closest("[data-s8-signout]")) {
      const out = q("[data-shell-signout]");
      if (out) out.click();
      return;
    }
    if (e.target.closest && e.target.closest("[data-s8-export-csv]")) {
      confirmDialog({
        title: "Export commissions as CSV?",
        bodyHtml: "<p>This downloads <b>perivelle-commissions.csv</b> with the commissions matching the "
          + "current Commissions filters (all of them if no filter is set).</p>"
          + "<p>It contains client names, contact details, notes and form answers. "
          + "Keep the file somewhere private.</p>",
        cancelLabel: "Cancel",
        confirmLabel: "Download CSV",
      }).then((choice) => {
        if (choice !== "confirm") return;
        const csvBtn = q("#exportCsv");
        if (csvBtn) csvBtn.click();
      });
      return;
    }
    /* unsaved protection when leaving Legal via main nav */
    const nav = e.target.closest ? e.target.closest("[data-tab],[data-goto-cms],[data-shell-nav]") : null;
    if (nav && legalMode() && dirty() && !nav.closest("#cmsPanel")) {
      e.preventDefault(); e.stopPropagation();
      confirmDialog({
        title: "Unsaved changes",
        bodyHtml: "<p>You have unsaved changes in the Legal &amp; Forms editor. "
          + "Leaving now keeps the draft in the editor, but it is not saved yet.</p>",
        cancelLabel: "Stay and save",
        confirmLabel: "Leave anyway",
      }).then((choice) => { if (choice === "confirm") redispatch(nav); });
    }
  }, true);

  function markBuilderDirty() {
    const host = builderHost();
    if (host) host.dispatchEvent(new Event("input", { bubbles: true }));
  }
  document.addEventListener("input", (e) => {
    if (e.target && e.target.dataset && e.target.dataset.cmsField === "schema" && e.isTrusted) {
      rawJsonEdited = true;
    }
    if (legalMode()) scheduleSync();
  });
  document.addEventListener("change", () => { if (legalMode()) scheduleSync(); });
  document.addEventListener("admin-cms-loaded", () => scheduleSync());
  document.addEventListener("admin-cms-dirty", () => scheduleSync());
  document.addEventListener("admin-dashboard-loaded", () => scheduleSync());
  window.addEventListener("hashchange", () => scheduleSync());

  function syncAll() {
    syncLegalOverview();
    annotateRecords();
    syncEditorContext();
    syncTermsPreview();
    syncBuilder();
    syncSettingsHub();
  }
  let scheduled = false;
  function scheduleSync() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; syncAll(); });
  }
  const observer = new MutationObserver(scheduleSync);
  observer.observe(document.body, { childList: true, subtree: true });
  syncAll();
})();
