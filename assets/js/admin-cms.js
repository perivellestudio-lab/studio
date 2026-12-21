(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const state = { data: {}, resource: "works", editing: null, editorTarget: null, loading: false, loaded: false };
  const definitions = [
    {
      id: "producers", label: "Producers", noun: "producer", keys: ["producer_id"], title: r => r.display_name || r.producer_id,
      subtitle: r => [r.alias, r.role_title].filter(Boolean).join(" · "),
      status: r => r.is_visible ? "Visible" : "Hidden",
      fields: [
        { key: "producer_id", label: "Producer ID", type: "text", required: true, hint: "2–50 lowercase letters, numbers, hyphens or underscores." },
        { key: "display_name", label: "Display name", type: "text", required: true },
        { key: "alias", label: "Alias", type: "text" },
        { key: "role_title", label: "Role / title", type: "text" },
        { key: "biography", label: "Biography", type: "textarea", wide: true },
        { key: "avatar_url", label: "Profile image URL", type: "upload", uploadCategory: "producers" },
        { key: "banner_url", label: "Banner image URL", type: "upload", uploadCategory: "producers" },
        { key: "social_links", label: "Social links", type: "json", default: "{}", wide: true, hint: 'Example: {"twitter":"https://x.com/...","soundcloud":"https://soundcloud.com/..."}' },
        { key: "specializations", label: "Specializations (one per line)", type: "tags", wide: true },
        { key: "genres", label: "Genres (one per line)", type: "tags" },
        { key: "equipment", label: "Equipment", type: "json", default: "{}", wide: true },
        { key: "credits", label: "Additional credits (one per line)", type: "tags", wide: true },
        { key: "commission_status", label: "Commission status", type: "select", options: [["not_listed","Not listed"],["open","Open"],["limited_slots","Limited slots"],["waitlist","Waitlist"],["closed","Closed"]], default: "not_listed" },
        { key: "appearance", label: "Appearance settings", type: "json", default: "{}", wide: true },
        { key: "is_visible", label: "Visible on site", type: "boolean", default: true },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 }
      ]
    },
    {
      id: "categories", label: "Categories", noun: "category", keys: ["category_id"], title: r => r.name || r.category_id,
      subtitle: r => r.category_id, status: r => r.is_visible ? "Visible" : "Hidden",
      fields: [
        { key: "category_id", label: "Category ID", type: "text", required: true, hint: "Lowercase ID, e.g. cinematic-music." },
        { key: "name", label: "Category name", type: "text", required: true },
        { key: "description", label: "Description", type: "textarea", wide: true },
        { key: "is_visible", label: "Visible on site", type: "boolean", default: true },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 }
      ]
    },
    {
      id: "works", label: "Works", noun: "work", keys: ["work_id"], title: r => r.title || r.work_id,
      subtitle: r => [r.slug, state.data.categories?.find(c => c.category_id === r.category_id)?.name].filter(Boolean).join(" · "),
      status: r => r.visibility === "published" ? "Published" : r.visibility === "archived" ? "Archived" : "Draft",
      fields: [
        { key: "work_id", label: "Work ID", type: "text", required: true, hint: "Stable identifier, lowercase with hyphens or underscores." },
        { key: "slug", label: "URL slug", type: "slug", required: true },
        { key: "title", label: "Work title", type: "text", required: true },
        { key: "category_id", label: "Category", type: "relation", relation: "categories", relationKey: "category_id", relationLabel: r => r.name, nullable: true, emptyLabel: "Uncategorized" },
        { key: "description", label: "Description", type: "textarea", wide: true },
        { key: "cover_image_url", label: "Cover image URL", type: "upload", uploadCategory: "portfolio" },
        { key: "video_url", label: "Legacy video link", type: "url" },
        { key: "audio_url", label: "MP3 preview URL", type: "audio" },
        { key: "visibility", label: "Visibility", type: "select", options: [["draft","Draft"],["published","Published"],["archived","Archived"]], default: "draft" },
        { key: "is_featured", label: "Featured work", type: "boolean", default: false },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 },
        { key: "metadata", label: "Additional metadata", type: "json", default: "{}", wide: true }
      ]
    },
    {
      id: "services", label: "Services", noun: "service", keys: ["service_id"], title: r => r.name || r.service_id,
      subtitle: r => [r.slug, r.legacy_price_label || (r.starting_price != null ? r.currency + " " + r.starting_price : "")].filter(Boolean).join(" · "),
      status: r => r.status === "published" ? "Published" : r.status === "archived" ? "Archived" : "Draft",
      fields: [
        { key: "service_id", label: "Service ID", type: "text", required: true, hint: "Stable ID, lowercase with hyphens." },
        { key: "slug", label: "URL slug", type: "slug", required: true },
        { key: "name", label: "Service name", type: "text", required: true },
        { key: "short_description", label: "Short description", type: "text" },
        { key: "description", label: "Full description", type: "textarea", wide: true },
        { key: "thumbnail_url", label: "Thumbnail image URL", type: "upload", uploadCategory: "portfolio" },
        { key: "pricing_model", label: "Pricing model", type: "select", options: [["quote","Quote"],["fixed","Fixed price"],["starting_at","Starting at"],["packages","Packages"]], default: "quote" },
        { key: "starting_price", label: "Starting price", type: "number", nullable: true },
        { key: "currency", label: "Currency", type: "text", default: "USD" },
        { key: "legacy_price_label", label: "Old price text", type: "text", hint: "Preserves the old price text when no numeric price is set." },
        { key: "estimated_delivery_days", label: "Estimated delivery (days)", type: "number", integer: true, nullable: true },
        { key: "included_revisions", label: "Included revisions", type: "number", integer: true, nullable: true },
        { key: "deliverables", label: "Deliverables (one per line)", type: "tags", wide: true },
        { key: "client_requirements", label: "Client requirements (one per line)", type: "tags", wide: true },
        { key: "terms_markdown", label: "Service terms (Markdown)", type: "textarea", wide: true },
        { key: "faq", label: "FAQ", type: "json", default: "[]", wide: true, hint: 'Example: [{"question":"How long?","answer":"Usually 2 weeks."}]' },
        { key: "status", label: "Publication status", type: "select", options: [["draft","Draft"],["published","Published"],["archived","Archived"]], default: "draft" },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 }
      ]
    },
    {
      id: "service_packages", label: "Packages", noun: "package", keys: ["package_id"], title: r => r.name,
      subtitle: r => {
        const service = state.data.services?.find(s => s.service_id === r.service_id);
        return [service?.name || r.service_id, r.price_amount == null ? "Quote" : (r.currency || "USD") + " " + r.price_amount].join(" · ");
      },
      status: r => r.is_active ? "Active" : "Inactive",
      fields: [
        { key: "service_id", label: "Parent service", type: "relation", relation: "services", relationKey: "service_id", relationLabel: r => r.name, required: true },
        { key: "name", label: "Package name", type: "text", required: true },
        { key: "description", label: "Description", type: "textarea", wide: true },
        { key: "price_amount", label: "Price amount", type: "number", nullable: true },
        { key: "currency", label: "Currency", type: "text", default: "USD" },
        { key: "estimated_delivery_days", label: "Estimated delivery (days)", type: "number", integer: true, nullable: true },
        { key: "included_revisions", label: "Included revisions", type: "number", integer: true, nullable: true },
        { key: "deliverables", label: "Deliverables (one per line)", type: "tags", wide: true },
        { key: "is_active", label: "Active", type: "boolean", default: true },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 }
      ]
    },
    {
      id: "service_addons", label: "Add-ons", noun: "add-on", keys: ["addon_id"], title: r => r.name,
      subtitle: r => {
        const service = state.data.services?.find(s => s.service_id === r.service_id);
        return [service?.name || r.service_id, r.price_amount == null ? "Quote" : (r.currency || "USD") + " " + r.price_amount].join(" · ");
      },
      status: r => r.is_active ? "Active" : "Inactive",
      fields: [
        { key: "service_id", label: "Parent service", type: "relation", relation: "services", relationKey: "service_id", relationLabel: r => r.name, required: true },
        { key: "name", label: "Add-on name", type: "text", required: true },
        { key: "description", label: "Description", type: "textarea", wide: true },
        { key: "price_amount", label: "Price amount", type: "number", nullable: true },
        { key: "currency", label: "Currency", type: "text", default: "USD" },
        { key: "additional_delivery_days", label: "Additional delivery (days)", type: "number", integer: true, nullable: true },
        { key: "is_active", label: "Active", type: "boolean", default: true },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 }
      ]
    },
    {
      id: "tos_versions", label: "Terms of Service", noun: "Terms version", keys: ["tos_version_id"], title: r => (r.title || "Terms of Service") + " · v" + r.version_number,
      subtitle: r => r.service_id ? (state.data.services?.find(x => x.service_id === r.service_id)?.name || r.service_id) : "Global policy",
      status: r => r.status === "published" ? "Published" : r.status === "archived" ? "Archived" : "Draft",
      fields: [
        { key: "service_id", label: "Applies to service", type: "relation", relation: "services", relationKey: "service_id", relationLabel: r => r.name, nullable: true, emptyLabel: "Global Terms of Service" },
        { key: "version_number", label: "Version number", type: "number", integer: true, required: true, default: 1 },
        { key: "title", label: "Policy title", type: "text", required: true, default: "Terms of Service" },
        { key: "agreement_text", label: "Acceptance statement", type: "text", required: true, default: "I have read and agree to the Terms of Service." },
        { key: "status", label: "Status", type: "select", options: [["draft","Draft"],["published","Published"],["archived","Archived"]], default: "draft" },
        { key: "effective_at", label: "Effective date", type: "date", nullable: true, hint: "Optional. Leave blank to publish immediately when you publish." },
        { key: "published_at", label: "Published at", type: "text", nullable: true, readOnly: true, hint: "Set automatically when this version is published." }
      ]
    },
    {
      id: "tos_sections", label: "ToS sections", noun: "ToS section", keys: ["tos_section_id"], title: r => r.heading || r.section_key,
      subtitle: r => state.data.tos_versions?.find(x => x.tos_version_id === r.tos_version_id)?.title || r.tos_version_id,
      status: r => state.data.tos_versions?.find(x => x.tos_version_id === r.tos_version_id)?.status || "Unlinked",
      fields: [
        { key: "tos_version_id", label: "Terms version", type: "relation", relation: "tos_versions", relationKey: "tos_version_id", relationLabel: r => (r.title || "Terms") + " · v" + r.version_number, relationFilter: r => r.status === "draft", required: true, relationEmptyLabel: "No draft Terms version yet", relationEmptyHint: "Sections can only be added to a draft Terms version. Create a draft Terms version first, then add its sections.", relationCreateLabel: "＋ Create draft Terms version" },
        { key: "section_key", label: "Section key", type: "slug", required: true },
        { key: "heading", label: "Heading", type: "text", required: true },
        { key: "content_markdown", label: "Section content", type: "textarea", wide: true, hint: "Supports headings (#), bullets (-), bold (**text**) and italic (*text*)." },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 }
      ]
    },
    {
      id: "commission_forms", label: "Commission forms", noun: "commission form", keys: ["form_id"], title: r => r.name,
      subtitle: r => state.data.services?.find(x => x.service_id === r.service_id)?.name || r.service_id,
      status: r => r.is_active ? "Active" : "Inactive",
      fields: [
        { key: "service_id", label: "Service", type: "relation", relation: "services", relationKey: "service_id", relationLabel: r => r.name, required: true },
        { key: "name", label: "Form name", type: "text", required: true },
        { key: "description", label: "Description", type: "textarea", wide: true },
        { key: "is_active", label: "Active", type: "boolean", default: true },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 }
      ]
    },
    {
      id: "commission_form_versions", label: "Form versions", noun: "form version", keys: ["form_version_id"], title: r => {
        const form = state.data.commission_forms?.find(x => x.form_id === r.form_id);
        return (form?.name || "Commission form") + " · v" + r.version_number;
      },
      subtitle: r => state.data.commission_forms?.find(x => x.form_id === r.form_id)?.service_id || r.form_id,
      status: r => r.status === "published" ? "Published" : r.status === "archived" ? "Archived" : "Draft",
      fields: [
        { key: "form_id", label: "Commission form", type: "relation", relation: "commission_forms", relationKey: "form_id", relationLabel: r => r.name, relationFilter: r => r.is_active === true, required: true, relationEmptyLabel: "No active commission form yet", relationEmptyHint: "A form version needs an active commission form. Create a commission form first (new forms start active), then add its version.", relationCreateLabel: "＋ Create commission form first" },
        { key: "version_number", label: "Version number", type: "number", integer: true, required: true, default: 1 },
        { key: "status", label: "Status", type: "select", options: [["draft","Draft"],["published","Published"],["archived","Archived"]], default: "draft" },
        { key: "schema", label: "Form fields", type: "json", wide: true, default: JSON.stringify({ fields: [
          { id: "name", label: "Name / stage name", type: "text", required: true, system: "name", maxLength: 80 },
          { id: "contact", label: "Discord username", type: "text", required: true, system: "contact", maxLength: 120 },
          { id: "license", label: "Usage / license preference", type: "select", required: true, system: "license", options: ["Non-Exclusive", "Exclusive / Full Buyout", "Not sure — please advise"] },
          { id: "moodBpm", label: "Genre / mood / BPM", type: "text", system: "moodBpm", maxLength: 180 },
          { id: "duration", label: "Duration / deliverables", type: "text", system: "duration", maxLength: 180 },
          { id: "character", label: "Project concept & creative direction", type: "textarea", required: true, system: "character", minLength: 20, maxLength: 1500 },
          { id: "reference", label: "References", type: "textarea", system: "reference", maxLength: 900 },
          { id: "deadline", label: "Preferred deadline", type: "date", system: "deadline" },
          { id: "budget", label: "Budget range", type: "text", system: "budget", maxLength: 100 },
          { id: "extra", label: "Additional notes", type: "textarea", system: "extra", maxLength: 900 }
        ] }, null, 2) }
      ]
    },
    {
      id: "work_producers", label: "Work credits", noun: "credit", keys: ["work_id","producer_id"],
      title: r => {
        const work = state.data.works?.find(w => w.work_id === r.work_id);
        const producer = state.data.producers?.find(p => p.producer_id === r.producer_id);
        return (work?.title || r.work_id) + " — " + (producer?.display_name || r.producer_id);
      },
      subtitle: r => r.credit_role || "Producer",
      status: () => "Linked",
      fields: [
        { key: "work_id", label: "Work", type: "relation", relation: "works", relationKey: "work_id", relationLabel: r => r.title, required: true },
        { key: "producer_id", label: "Producer", type: "relation", relation: "producers", relationKey: "producer_id", relationLabel: r => r.display_name, required: true },
        { key: "credit_role", label: "Credit role", type: "text", default: "Producer" },
        { key: "display_order", label: "Display order", type: "number", integer: true, default: 0 }
      ]
    }
  ];

  const byId = id => definitions.find(item => item.id === id) || definitions[0];
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const encodeParams = values => new URLSearchParams(values).toString();

  // --- Simplify S1+S2: Basic/Advanced split, auto-suggested IDs, dirty state ---
  // Technical fields live in a collapsed Advanced section; nothing is removed
  // and serialize order/payload shape are unchanged (def.fields order).
  const ADVANCED_KEYS = new Set(["slug", "display_order", "legacy_price_label", "is_visible", "section_key", "published_at"]);
  function isAdvancedField(def, field) {
    if (ADVANCED_KEYS.has(field.key)) return true;
    // Record IDs/keys, but never relation keys (parent service, work, producer…)
    return def.keys.includes(field.key) && field.type !== "relation";
  }
  // Works editor (Works v4): MP3 preview + cover are the main flow.
  // video_url is Legacy read-only: an old value stays visible and is
  // saved back unchanged (serializeEditor guard), but it cannot be
  // added or edited here. Upload dropdown + small dropzone feed
  // audio_url / cover_image_url through the existing upload flow.
  function worksFieldsHtml(def, values, editing) {
    const byKey = key => def.fields.find(field => field.key === key);
    const render = field => renderField(field, values?.[field.key], editing, "", def);
    let html = ["title", "category_id", "description"].map(key => render(byKey(key))).join("");
    const audioVal = values?.audio_url ?? "";
    const coverVal = values?.cover_image_url ?? "";
    const videoVal = values?.video_url ?? "";
    html += `<div class="cms-field cms-field-wide cms-works-upload">
      <span>MP3 preview &amp; cover</span>
      <p class="cms-works-guide">Empty categories are hidden on Works. A work without an MP3 preview shows “No audio yet”. Published BGM works and published Freebies play in the bottom player pool (automatic shuffle).</p>
      <div class="cms-works-upload-row">
        <details class="cms-upload-menu"><summary>Upload</summary><div class="cms-upload-menu-list">
          <label class="cms-upload-trigger">Upload MP3 preview <input type="file" accept=".mp3,audio/mpeg" data-cms-upload="audio_url" data-upload-kind="audio"></label>
          <label class="cms-upload-trigger">Upload cover <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" data-cms-upload="cover_image_url" data-upload-category="portfolio"></label>
        </div></details>
        <div class="cms-works-dropzone" data-works-dropzone><strong>Drop MP3 or cover image here</strong><small>MP3 preview max 15 MB · Cover max 10 MB</small></div>
      </div>
      <label class="cms-works-url"><span>MP3 preview URL</span><input type="url" data-cms-field="audio_url" value="${escapeHtml(audioVal)}" placeholder="https://…"><small class="cms-field-hint" data-upload-status="audio_url">MP3 only · max 15 MB</small></label>
      <label class="cms-works-url"><span>Cover image URL</span><input type="url" data-cms-field="cover_image_url" value="${escapeHtml(coverVal)}" placeholder="https://…"><small class="cms-field-hint" data-upload-status="cover_image_url">JPG, PNG, WebP or AVIF · max 10 MB</small></label>
    </div>`;
    html += ["visibility", "is_featured", "metadata"].map(key => render(byKey(key))).join("");
    html += `<details class="cms-advanced cms-legacy"><summary>Legacy — old video link (read-only)</summary><div class="cms-legacy-body">`
      + (String(videoVal).trim()
        ? `<label class="cms-field"><span>Legacy video link</span><input type="url" data-cms-field="video_url" value="${escapeHtml(videoVal)}" readonly></label><small class="cms-field-hint">Kept from before and saved as-is. It cannot be changed here; new works use an MP3 preview and cover.</small>`
        : `<p class="cms-legacy-empty">No old video link on this work. New works use an MP3 preview and cover.</p>`)
      + `</div></details>`;
    const advanced = def.fields.filter(field => isAdvancedField(def, field));
    html += `<details class="cms-advanced"><summary>Advanced — ID, order &amp; technical fields</summary>`
      + `<div class="cms-editor-fields cms-advanced-fields">${advanced.map(render).join("")}</div></details>`;
    return html;
  }
  function fieldsHtml(def, values, editing, idPrefix = "") {
    if (def.id === "works" && !idPrefix) return worksFieldsHtml(def, values, editing);
    const basic = def.fields.filter(field => !isAdvancedField(def, field));
    const advanced = def.fields.filter(field => isAdvancedField(def, field));
    const render = field => renderField(field, values?.[field.key], editing, idPrefix, def);
    let html = basic.map(render).join("");
    if (advanced.length) {
      html += `<details class="cms-advanced"><summary>Advanced — ID, order &amp; technical fields</summary>`
        + `<div class="cms-editor-fields cms-advanced-fields">${advanced.map(render).join("")}</div></details>`;
    }
    return html;
  }
  function focusField(node) {
    if (!node) return;
    const details = node.closest("details");
    if (details) details.open = true;
    node.focus();
  }
  const slugify = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/g, "");
  // Auto-suggest targets/sources for NEW records only.
  const AUTO_SOURCE_KEYS = ["title", "name", "display_name", "heading"];
  function autoTargetKeys(def) {
    return def.fields.filter(field => (field.key === "slug" || field.key === "section_key"
      || (def.keys.includes(field.key) && field.type !== "relation"))).map(field => field.key);
  }
  function suggestAutoFields(def, root) {
    const sourceKey = AUTO_SOURCE_KEYS.find(key => def.fields.some(field => field.key === key));
    if (!sourceKey) return;
    const source = $(`[data-cms-field="${sourceKey}"]`, root);
    if (!source) return;
    const base = slugify(source.value);
    for (const key of autoTargetKeys(def)) {
      const node = $(`[data-cms-field="${key}"]`, root);
      if (!node || node.disabled || node.dataset.cmsManual === "1") continue;
      let suggestion = base;
      if (suggestion) {
        const taken = new Set((state.data[def.id] || []).map(row => String(row[key] ?? "")));
        let suffix = 2;
        while (taken.has(suggestion)) suggestion = base + "-" + (suffix++);
      }
      node.value = suggestion;
    }
  }

  // Dirty tracking for the main record editor. Console listens for
  // 'admin-cms-dirty' on window and/or reads window.__pvCmsDirty.
  let editorBaseline = null;
  let editorDirty = false;
  let relatedDirty = false; // inline package/add-on/credit edits (own save)
  function editorFingerprint() {
    const host = $("#cmsEditorFields");
    if (!host) return "";
    return JSON.stringify($$("[data-cms-field]", host).map(node => [
      node.dataset.cmsField, node.type === "checkbox" ? node.checked : node.value
    ]));
  }
  function setDirty(dirty, force = false) {
    const changed = dirty !== editorDirty;
    editorDirty = dirty;
    window.__pvCmsDirty = dirty;
    $("#cmsEditor")?.classList.toggle("is-dirty", dirty);
    if (changed || force) window.dispatchEvent(new CustomEvent("admin-cms-dirty", { detail: { dirty } }));
  }
  function refreshDirty() {
    const mainDirty = editorBaseline !== null && editorFingerprint() !== editorBaseline;
    setDirty(mainDirty || relatedDirty);
  }
  function resetDirtyBaseline() {
    editorBaseline = editorFingerprint();
    setDirty(false, true);
  }
  function confirmLeaveIfDirty() {
    if (!editorDirty) return true;
    return window.confirm("You have unsaved changes in this record. Leave without saving?");
  }

  async function api(resource, method = "GET", body = null, keys = {}) {
    const params = { resource, ...keys };
    const response = await fetch("/api/admin-cms?" + encodeParams(params), {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) throw new Error(result.message || "The CMS request failed.");
    return result;
  }

  function setNotice(message, tone = "info") {
    const node = $("#cmsNotice");
    if (!node) return;
    node.textContent = message || "";
    node.dataset.tone = tone;
    node.classList.toggle("is-visible", Boolean(message));
  }

  function returnEditorToHost() {
    const editor = $("#cmsEditor");
    const host = $("#cmsEditorHost");
    if (!editor || !host) return;
    host.appendChild(editor);
    host.classList.toggle("has-editor", !editor.classList.contains("hidden"));
  }

  function placeEditorUnderTarget() {
    const editor = $("#cmsEditor");
    const host = $("#cmsEditorHost");
    const empty = $("#cmsEditorEmpty");
    if (!editor || !host) return;
    if (editor.parentElement !== host) host.appendChild(editor);
    host.classList.toggle("has-editor", !editor.classList.contains("hidden"));
    if (empty) empty.classList.toggle("hidden", !editor.classList.contains("hidden"));
    const def = activeDefinition();
    $$("#cmsRecords [data-cms-record-index]").forEach(wrap => {
      const record = activeRecords()[Number(wrap.dataset.cmsRecordIndex)];
      const selected = Boolean(record && state.editorTarget && !editor.classList.contains("hidden")
        && def.keys.every(key => String(record[key]) === String(state.editorTarget[key])));
      wrap.classList.toggle("is-selected", selected);
    });
  }

  function closeEditor() {
    const editor = $("#cmsEditor");
    if (editor) editor.classList.add("hidden");
    editorBaseline = null;
    relatedDirty = false;
    setDirty(false, true);
    state.editing = null;
    state.editorTarget = null;
    const related = $("#cmsRelated");
    if (related) related.innerHTML = "";
    returnEditorToHost();
    placeEditorUnderTarget();
  }

  async function loadData() {
    if (state.loading) return;
    state.loading = true;
    returnEditorToHost();
    $("#cmsRecords").innerHTML = '<div class="cms-empty">Loading CMS records…</div>';
    try {
      const result = await api("all");
      state.data = result.data || {};
      state.loaded = true;
      window.__pvCmsData = state.data;
      document.dispatchEvent(new Event("admin-cms-loaded"));
      renderRecords();
      setNotice("CMS records are up to date.", "success");
    } catch (error) {
      $("#cmsRecords").innerHTML = '<div class="cms-empty">Could not load the CMS records.</div>';
      setNotice(error.message, "error");
    } finally {
      state.loading = false;
    }
  }

  function activeDefinition() { return byId(state.resource); }
  function activeRecords() { return Array.isArray(state.data[state.resource]) ? state.data[state.resource] : []; }

  function renderResources() {
    $$("#cmsResourceNav [data-cms-resource]").forEach(button => {
      const active = button.dataset.cmsResource === state.resource;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
      const records = state.data[button.dataset.cmsResource] || [];
      button.classList.toggle("is-empty", records.length === 0);
      const count = $(`[data-cms-count="${button.dataset.cmsResource}"]`);
      if (count) count.textContent = records.length;
    });
  }

  let poolWorkIdSet = new Set();
  function recordChips(record) {
    const chips = [];
    if (state.resource === "works") {
      if (!String(record.audio_url || "").trim()) chips.push(["No audio yet", "warn"]);
      if (!String(record.cover_image_url || "").trim()) chips.push(["No cover", "warn"]);
      if (String(record.video_url || "").trim()) chips.push(["Legacy video link", "legacy"]);
      if (poolWorkIdSet.has(record.work_id)) chips.push(["In pool", "pool"]);
    } else if (state.resource === "categories") {
      const hasPublished = (state.data.works || []).some(w =>
        w.category_id === record.category_id && w.visibility === "published");
      if (!hasPublished) chips.push(["Empty — hidden on Works", "warn"]);
    }
    if (!chips.length) return "";
    return '<span class="cms-chips">' + chips.map(([label, tone]) =>
      '<span class="cms-chip" data-tone="' + tone + '">' + escapeHtml(label) + "</span>").join("") + "</span>";
  }
  function recordSummary(record, def, index) {
    const title = def.title(record);
    const subtitle = def.subtitle(record) || def.keys.map(key => record[key]).join(" · ");
    const status = def.status(record);
    const badge = status === "Published" ? "Live" : status;
    const lockedSection = state.resource === "tos_sections" && String(status).toLowerCase() === "published";
    const keyLabel = def.keys.map(key => record[key]).join(" / ");
    return `<div class="cms-record-wrap" data-cms-record-index="${index}">
      <article class="cms-record">
      <div class="cms-record-copy">
        <div class="cms-record-topline"><strong>${escapeHtml(title)}</strong><span class="cms-status" data-status="${escapeHtml(String(status).toLowerCase().replace(/[^a-z]+/g, "-"))}">${escapeHtml(badge)}</span>${recordChips(record)}</div>
        <p>${escapeHtml(subtitle)}</p>
        <small>${escapeHtml(keyLabel)}</small>
      </div>
      <div class="cms-record-actions">
        ${(["tos_versions","commission_form_versions"].includes(state.resource) && record.status === "draft") ? '<button class="btn" type="button" data-cms-publish="' + index + '">Publish</button>' : ""}
        ${(["tos_versions","commission_forms"].includes(state.resource)) ? '<button class="btn alt" type="button" data-cms-next-version="' + index + '">New version</button>' : ""}
        <button class="btn alt" type="button" data-cms-edit="${index}" ${(["tos_versions","commission_form_versions"].includes(state.resource) && record.status === "published") || lockedSection ? "disabled" : ""}>Edit</button>
        <button class="btn alt" type="button" data-cms-archive="${index}" ${lockedSection ? "disabled" : ""}>${state.resource === "work_producers" ? "Remove link" : "Archive"}</button>
      </div>
      </article>
    </div>`;
  }

  // Legal/Form empty states: one sentence on the static fallback + first step.
  function emptyStateHtml() {
    const addBtn = label => '<div class="cms-empty-action"><button class="btn" type="button" data-cms-empty-add>' + escapeHtml(label) + "</button></div>";
    const goBtn = (resource, label) => '<div class="cms-empty-action"><button class="btn" type="button" data-cms-empty-resource="' + resource + '">' + escapeHtml(label) + "</button></div>";
    switch (state.resource) {
      case "tos_versions":
        return "No Terms yet — the public site shows no CMS Terms until you create and publish a version here."
          + addBtn("＋ Create draft Terms version");
      case "tos_sections":
        return (state.data.tos_versions || []).some(row => row.status === "draft")
          ? "No sections yet — add the first section to your draft Terms version." + addBtn("＋ Add section")
          : "No sections yet — sections belong to a draft Terms version, and the public site shows no CMS Terms until one is published."
            + goBtn("tos_versions", "＋ Create draft Terms version first");
      case "commission_forms":
        return "No commission form yet — the public site uses its built-in static commission form until you publish a CMS form version."
          + addBtn("＋ Add commission form");
      case "commission_form_versions":
        return (state.data.commission_forms || []).some(row => row.is_active === true)
          ? "No form version yet — the public site uses its built-in static commission form until you publish a version."
            + addBtn("＋ Add form version")
          : "No form version yet — the public site uses its built-in static commission form until you publish a version."
            + goBtn("commission_forms", "＋ Create commission form first");
      default:
        return "No records yet. Add the first one to get started.";
    }
  }

  function renderRecords() {
    const def = activeDefinition();
    const search = ($("#cmsSearch")?.value || "").trim().toLowerCase();
    const records = activeRecords();
    const visible = records.map((record, index) => ({ record, index })).filter(({ record }) => {
      return !search || JSON.stringify(record).toLowerCase().includes(search);
    });
    returnEditorToHost();
    poolWorkIdSet = new Set(typeof window.pvComputePool === "function"
      ? window.pvComputePool(state.data.works || [], state.data.categories || [],
          window.__pvFreebiesSaved || []).poolWorkIds
      : []);
    renderResources();
    $("#cmsCollectionTitle").textContent = def.label;
    $("#cmsCollectionMeta").textContent = search ? "Showing " + visible.length + " of " + records.length + " records" : records.length + (records.length === 1 ? " record" : " records");
    $("#cmsRecords").innerHTML = visible.length
      ? visible.map(({ record, index }) => recordSummary(record, def, index)).join("")
      : '<div class="cms-empty">' + (search ? "No records match this search." : emptyStateHtml()) + '</div>';
    $("#cmsAddRecord").textContent = "＋ Add " + def.noun;
    placeEditorUnderTarget();
  }

  function currentRelationOptions(field) {
    const rows = state.data[field.relation] || [];
    return typeof field.relationFilter === "function" ? rows.filter(field.relationFilter) : rows;
  }

  function renderField(field, value, editing, idPrefix = "", ownerDef = null) {
    const id = "cms-field-" + idPrefix + field.key;
    const val = value === undefined ? (field.default ?? (field.type === "json" ? "{}" : "")) : value;
    const disabled = editing && field.key && (ownerDef || activeDefinition()).keys.includes(field.key);
    const wide = field.wide ? " cms-field-wide" : "";
    const hint = field.hint ? '<small class="cms-field-hint">' + escapeHtml(field.hint) + "</small>" : "";
    if (field.type === "boolean") {
      return `<label class="cms-field cms-field-check${wide}" for="${id}">
        <input id="${id}" type="checkbox" data-cms-field="${field.key}" ${val === true ? "checked" : ""}>
        <span><strong>${escapeHtml(field.label)}</strong>${hint}</span>
      </label>`;
    }
    if (field.type === "select" || field.type === "relation") {
      let options = [];
      if (field.type === "select") options = field.options || [];
      else {
        const rows = currentRelationOptions(field);
        // Keep the current value selectable even when the relation filter
        // (e.g. draft-only) would hide it, so an existing record never
        // renders as a blank required select.
        const current = val === undefined || val === null || val === "" ? null
          : (state.data[field.relation] || []).find(row => String(row[field.relationKey]) === String(val));
        if (current && !rows.some(row => String(row[field.relationKey]) === String(val))) {
          options = [[current[field.relationKey], field.relationLabel(current) + (current.status ? " (" + current.status + ")" : "")]];
        }
        options = options.concat(rows.map(row => [row[field.relationKey], field.relationLabel(row)]));
      }
      // Required relation with no options: always explain why + offer the
      // Create-first step (generalized Terms pattern, incl. related forms).
      const relationDef = field.type === "relation" ? byId(field.relation) : null;
      const deadEnd = field.type === "relation" && field.required && !options.length;
      const empty = field.nullable ? '<option value="">' + escapeHtml(field.emptyLabel || "None") + "</option>"
        : options.length ? "" : '<option value="" disabled selected>' + escapeHtml(field.relationEmptyLabel || ("No " + relationDef.noun + " yet")) + "</option>";
      const optionHtml = options.map(([key, label]) => `<option value="${escapeHtml(key)}" ${String(val ?? "") === String(key) ? "selected" : ""}>${escapeHtml(label)}</option>`).join("");
      const emptyHint = deadEnd
        ? '<small class="cms-field-hint">' + escapeHtml(field.relationEmptyHint
          || ("This " + ((ownerDef || activeDefinition()).noun) + " needs a " + relationDef.noun + " first — none exists yet.")) + "</small>" : "";
      const createAction = deadEnd
        ? '<button class="btn alt cms-relation-create" type="button" data-cms-relation-create="' + escapeHtml(field.relation) + '">'
          + escapeHtml(field.relationCreateLabel || ("＋ Create " + relationDef.noun + " first")) + "</button>" : "";
      return `<label class="cms-field${wide}" for="${id}"><span>${escapeHtml(field.label)}${field.required ? " *" : ""}</span>
        <select id="${id}" data-cms-field="${field.key}" ${disabled ? "disabled" : ""}>${empty}${optionHtml}</select>${hint}${emptyHint}${createAction}</label>`;
    }
    if (field.type === "textarea" || field.type === "json" || field.type === "tags") {
      const textValue = field.type === "json" && typeof val !== "string" ? JSON.stringify(val, null, 2)
        : field.type === "tags" && Array.isArray(val) ? val.join("\n") : val;
      return `<label class="cms-field${wide}" for="${id}"><span>${escapeHtml(field.label)}${field.required ? " *" : ""}</span>
        <textarea id="${id}" data-cms-field="${field.key}" rows="${field.type === "json" ? 5 : 3}" ${disabled ? "disabled" : ""} placeholder="${field.type === "json" ? "Enter valid JSON…" : ""}">${escapeHtml(textValue)}</textarea>${hint}</label>`;
    }
    if (field.type === "upload") {
      return `<div class="cms-field cms-upload-field${wide}"><label for="${id}">${escapeHtml(field.label)}</label>
        <input id="${id}" type="url" data-cms-field="${field.key}" value="${escapeHtml(val)}" placeholder="https://…">
        <label class="cms-upload-trigger">Upload image <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" data-cms-upload="${field.key}" data-upload-category="${field.uploadCategory}"></label>
        <small class="cms-field-hint" data-upload-status="${field.key}">JPG, PNG, WebP or AVIF · max 10 MB</small>${hint}</div>`;
    }
    if (field.type === "audio") {
      return `<div class="cms-field cms-upload-field${wide}"><label for="${id}">${escapeHtml(field.label)}</label>
        <input id="${id}" type="url" data-cms-field="${field.key}" value="${escapeHtml(val)}" placeholder="https://…">
        <label class="cms-upload-trigger">Upload MP3 preview <input type="file" accept=".mp3,audio/mpeg" data-cms-upload="${field.key}" data-upload-kind="audio"></label>
        <small class="cms-field-hint" data-upload-status="${field.key}">MP3 only · max 15 MB</small>${hint}</div>`;
    }
    const inputType = field.type === "number" ? "number" : field.type === "url" ? "url" : field.type === "date" ? "date" : "text";
    const extras = field.type === "number" ? `step="${field.integer ? "1" : "0.01"}" min="0"` : "";
    // Date picker shows YYYY-MM-DD; keep the original ISO so an unchanged
    // date serializes back byte-identically (see serialize* date branch).
    const displayVal = field.type === "date" ? String(val || "").slice(0, 10) : val;
    const original = field.type === "date" && val ? ` data-cms-original="${escapeHtml(val)}"` : "";
    return `<label class="cms-field${wide}" for="${id}"><span>${escapeHtml(field.label)}${field.required ? " *" : ""}</span>
      <input id="${id}" type="${inputType}" data-cms-field="${field.key}" value="${escapeHtml(displayVal)}" ${extras} ${disabled ? "disabled" : ""} ${field.readOnly ? "readonly" : ""}${original} ${field.required ? "required" : ""}>
      ${hint}</label>`;
  }

  function initCommissionFormBuilder() {
    const rawNode = $('[data-cms-field="schema"]', $("#cmsEditorFields"));
    if (!rawNode) return;
    const rawField = rawNode.closest(".cms-field");
    let parsed = {};
    try { parsed = JSON.parse(rawNode.value || "{}"); } catch {}
    let fields = Array.isArray(parsed.fields) ? parsed.fields.map(field => ({ ...field })) : [];

    const host = document.createElement("section");
    host.className = "cms-form-builder";
    const head = document.createElement("div");
    head.className = "cms-form-builder-head";
    const copy = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = "Form field builder";
    const hint = document.createElement("p");
    hint.textContent = "Add and arrange the questions clients will answer. Connect the four required fields to Name, Contact, License and Creative brief.";
    copy.append(title, hint);
    head.appendChild(copy);
    const list = document.createElement("div");
    list.className = "cms-form-builder-list";
    const add = document.createElement("button");
    add.type = "button";
    add.className = "btn alt cms-form-builder-add";
    add.textContent = "+ Add field";
    const advanced = document.createElement("details");
    advanced.className = "cms-form-builder-advanced";
    const summary = document.createElement("summary");
    summary.textContent = "Advanced JSON editor";
    host.append(head, list, add, advanced);
    rawField.before(host);
    advanced.append(summary, rawField);
    const reloadBuilder = document.createElement("button");
    reloadBuilder.type = "button";
    reloadBuilder.className = "btn alt cms-form-builder-reload";
    reloadBuilder.textContent = "Load JSON into builder";
    reloadBuilder.addEventListener("click", () => {
      try {
        const nextSchema = JSON.parse(rawNode.value || "{}");
        fields = Array.isArray(nextSchema.fields) ? nextSchema.fields.map(field => ({ ...field })) : [];
        render();
        setNotice("Visual builder reloaded from the advanced JSON.", "success");
      } catch { setNotice("The advanced form JSON is invalid. Fix it before reloading.", "error"); }
    });
    advanced.appendChild(reloadBuilder);

    const types = ["text","textarea","select","checkbox","email","url","number","date"];
    const systems = ["","name","contact","license","moodBpm","duration","character","reference","deadline","budget","extra"];
    const labels = { "": "Not connected", name: "Client name", contact: "Discord contact", license: "License preference", moodBpm: "Genre / mood / BPM", duration: "Duration / deliverables", character: "Creative brief", reference: "References", deadline: "Preferred deadline", budget: "Budget", extra: "Additional notes" };

    function sync() {
      rawNode.value = JSON.stringify({ fields }, null, 2);
    }
    function control(labelText, value, type, onChange) {
      const wrap = document.createElement("label");
      wrap.className = "cms-form-builder-control" + (type === "textarea" ? " cms-form-builder-wide" : "");
      const label = document.createElement("span");
      label.textContent = labelText;
      const input = document.createElement(type === "textarea" ? "textarea" : "input");
      if (type !== "textarea") input.type = type || "text";
      input.value = value == null ? "" : String(value);
      input.addEventListener("input", () => onChange(input.value));
      wrap.append(label, input);
      return wrap;
    }
    function selectControl(labelText, value, options, onChange) {
      const wrap = document.createElement("label");
      wrap.className = "cms-form-builder-control";
      const label = document.createElement("span");
      label.textContent = labelText;
      const select = document.createElement("select");
      options.forEach(option => {
        const item = document.createElement("option");
        item.value = option.value;
        item.textContent = option.label;
        select.appendChild(item);
      });
      select.value = value || "";
      select.addEventListener("change", () => onChange(select.value));
      wrap.append(label, select);
      return wrap;
    }
    function render() {
      list.replaceChildren();
      fields.forEach((field, index) => {
        const row = document.createElement("article");
        row.className = "cms-form-builder-item";
        const top = document.createElement("div");
        top.className = "cms-form-builder-item-head";
        const itemTitle = document.createElement("strong");
        itemTitle.textContent = "FIELD " + String(index + 1).padStart(2, "0");
        const actions = document.createElement("div");
        actions.className = "cms-form-builder-item-actions";
        [["↑", index > 0, () => { [fields[index - 1], fields[index]] = [fields[index], fields[index - 1]]; render(); }],
         ["↓", index < fields.length - 1, () => { [fields[index + 1], fields[index]] = [fields[index], fields[index + 1]]; render(); }],
         ["Remove", true, () => { fields.splice(index, 1); render(); }]].forEach(([label, enabled, action]) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.disabled = !enabled;
          button.addEventListener("click", action);
          actions.appendChild(button);
        });
        top.append(itemTitle, actions);

        const grid = document.createElement("div");
        grid.className = "cms-form-builder-grid";
        grid.append(
          control("Field ID", field.id, "text", value => { field.id = value.trim(); sync(); }),
          control("Question label", field.label, "text", value => { field.label = value; sync(); }),
          selectControl("Input type", field.type, types.map(value => ({ value, label: value })), value => { field.type = value; if (value === "select" && !Array.isArray(field.options)) field.options = ["Option 1","Option 2"]; render(); }),
          selectControl("Connected to:", field.system, systems.map(value => ({ value, label: labels[value] })), value => { if (value) field.system = value; else delete field.system; sync(); })
        );
        const required = document.createElement("label");
        required.className = "cms-form-builder-required";
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = field.required === true;
        check.addEventListener("change", () => { field.required = check.checked; sync(); });
        const requiredText = document.createElement("span");
        requiredText.textContent = "Required field";
        required.append(check, requiredText);
        grid.appendChild(required);
        grid.append(
          control("Placeholder", field.placeholder, "text", value => { field.placeholder = value; sync(); }),
          control("Helper text", field.help, "text", value => { field.help = value; sync(); }),
          control("Minimum length", field.minLength, "number", value => { if (value === "") delete field.minLength; else field.minLength = Number(value); sync(); }),
          control("Maximum length", field.maxLength, "number", value => { if (value === "") delete field.maxLength; else field.maxLength = Number(value); sync(); })
        );
        if (field.type === "number") {
          grid.append(
            control("Minimum value", field.min, "number", value => { if (value === "") delete field.min; else field.min = Number(value); sync(); }),
            control("Maximum value", field.max, "number", value => { if (value === "") delete field.max; else field.max = Number(value); sync(); })
          );
        }
        if (field.type === "select") {
          const options = control("Options (one per line)", Array.isArray(field.options) ? field.options.join("\n") : "", "textarea", value => {
            field.options = value.split(/\r?\n/).map(item => item.trim()).filter(Boolean);
            sync();
          });
          options.classList.add("cms-form-builder-wide");
          grid.appendChild(options);
        }
        row.append(top, grid);
        list.appendChild(row);
      });
      sync();
    }
    add.addEventListener("click", () => {
      let suffix = fields.length + 1;
      while (fields.some(field => field.id === "custom_field_" + suffix)) suffix += 1;
      fields.push({ id: "custom_field_" + suffix, label: "New question", type: "text", required: false });
      render();
    });
    render();
  }

  function initKeyValueBuilder(fieldKey, config) {
    const rawNode = $('[data-cms-field="' + fieldKey + '"]', $("#cmsEditorFields"));
    if (!rawNode) return;
    const rawField = rawNode.closest(".cms-field");
    let rows = [];
    try {
      const parsed = JSON.parse(rawNode.value || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        rows = Object.entries(parsed).map(([key, value]) => ({ key: String(key), value: value == null ? "" : String(value) }));
      }
    } catch {}
    const host = document.createElement("section");
    host.className = "cms-form-builder";
    const head = document.createElement("div");
    head.className = "cms-form-builder-head";
    const copy = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = config.title;
    const hint = document.createElement("p");
    hint.textContent = config.hint;
    copy.append(title, hint);
    head.appendChild(copy);
    const list = document.createElement("div");
    list.className = "cms-form-builder-list";
    const add = document.createElement("button");
    add.type = "button";
    add.className = "btn alt cms-form-builder-add";
    add.textContent = config.addLabel || "+ Add row";
    const advanced = document.createElement("details");
    advanced.className = "cms-form-builder-advanced";
    const summary = document.createElement("summary");
    summary.textContent = "Advanced JSON editor";
    host.append(head, list, add, advanced);
    rawField.before(host);
    advanced.append(summary, rawField);
    const reloadBuilder = document.createElement("button");
    reloadBuilder.type = "button";
    reloadBuilder.className = "btn alt cms-form-builder-reload";
    reloadBuilder.textContent = "Load JSON into builder";
    reloadBuilder.addEventListener("click", () => {
      try {
        const parsed = JSON.parse(rawNode.value || "{}");
        rows = parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? Object.entries(parsed).map(([key, value]) => ({ key: String(key), value: value == null ? "" : String(value) }))
          : [];
        render();
        setNotice("Visual builder reloaded from the advanced JSON.", "success");
      } catch { setNotice("The advanced form JSON is invalid. Fix it before reloading.", "error"); }
    });
    advanced.appendChild(reloadBuilder);

    function sync() {
      const obj = {};
      rows.forEach(row => {
        const key = String(row.key || "").trim();
        if (key) obj[key] = row.value == null ? "" : String(row.value);
      });
      rawNode.value = JSON.stringify(obj, null, 2);
    }
    function control(labelText, value, type, onChange) {
      const wrap = document.createElement("label");
      wrap.className = "cms-form-builder-control";
      const label = document.createElement("span");
      label.textContent = labelText;
      const input = document.createElement("input");
      input.type = type || "text";
      input.value = value == null ? "" : String(value);
      input.addEventListener("input", () => onChange(input.value));
      wrap.append(label, input);
      return wrap;
    }
    function render() {
      list.replaceChildren();
      rows.forEach((row, index) => {
        const item = document.createElement("article");
        item.className = "cms-form-builder-item";
        const top = document.createElement("div");
        top.className = "cms-form-builder-item-head";
        const itemTitle = document.createElement("strong");
        itemTitle.textContent = config.itemLabel + " " + String(index + 1).padStart(2, "0");
        const actions = document.createElement("div");
        actions.className = "cms-form-builder-item-actions";
        [["↑", index > 0, () => { [rows[index - 1], rows[index]] = [rows[index], rows[index - 1]]; render(); }],
         ["↓", index < rows.length - 1, () => { [rows[index + 1], rows[index]] = [rows[index], rows[index + 1]]; render(); }],
         ["Remove", true, () => { rows.splice(index, 1); render(); }]].forEach(([label, enabled, action]) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.disabled = !enabled;
          button.addEventListener("click", action);
          actions.appendChild(button);
        });
        top.append(itemTitle, actions);
        const grid = document.createElement("div");
        grid.className = "cms-form-builder-grid";
        grid.append(
          control(config.keyLabel, row.key, "text", value => { row.key = value; sync(); }),
          control(config.valueLabel, row.value, config.valueType || "text", value => { row.value = value; sync(); })
        );
        item.append(top, grid);
        list.appendChild(item);
      });
      sync();
    }
    add.addEventListener("click", () => {
      rows.push({ key: "", value: "" });
      render();
      const inputs = list.querySelectorAll("input");
      const last = inputs[inputs.length - 2];
      if (last) last.focus();
    });
    render();
  }

  function initQaBuilder() {
    const rawNode = $('[data-cms-field="faq"]', $("#cmsEditorFields"));
    if (!rawNode) return;
    const rawField = rawNode.closest(".cms-field");
    let rows = [];
    try {
      const parsed = JSON.parse(rawNode.value || "[]");
      if (Array.isArray(parsed)) rows = parsed.filter(item => item && typeof item === "object").map(item => ({ question: String(item.question || ""), answer: String(item.answer || "") }));
    } catch {}
    const host = document.createElement("section");
    host.className = "cms-form-builder";
    const head = document.createElement("div");
    head.className = "cms-form-builder-head";
    const copy = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = "Frequently asked questions";
    const hint = document.createElement("p");
    hint.textContent = "Add the questions clients ask about this service, with the answer shown in the service details.";
    copy.append(title, hint);
    head.appendChild(copy);
    const list = document.createElement("div");
    list.className = "cms-form-builder-list";
    const add = document.createElement("button");
    add.type = "button";
    add.className = "btn alt cms-form-builder-add";
    add.textContent = "+ Add question";
    const advanced = document.createElement("details");
    advanced.className = "cms-form-builder-advanced";
    const summary = document.createElement("summary");
    summary.textContent = "Advanced JSON editor";
    host.append(head, list, add, advanced);
    rawField.before(host);
    advanced.append(summary, rawField);
    const reloadBuilder = document.createElement("button");
    reloadBuilder.type = "button";
    reloadBuilder.className = "btn alt cms-form-builder-reload";
    reloadBuilder.textContent = "Load JSON into builder";
    reloadBuilder.addEventListener("click", () => {
      try {
        const parsed = JSON.parse(rawNode.value || "[]");
        rows = Array.isArray(parsed) ? parsed.filter(item => item && typeof item === "object").map(item => ({ question: String(item.question || ""), answer: String(item.answer || "") })) : [];
        render();
        setNotice("Visual builder reloaded from the advanced JSON.", "success");
      } catch { setNotice("The advanced form JSON is invalid. Fix it before reloading.", "error"); }
    });
    advanced.appendChild(reloadBuilder);

    function sync() {
      const cleaned = rows.filter(row => String(row.question || "").trim() || String(row.answer || "").trim());
      rawNode.value = JSON.stringify(cleaned, null, 2);
    }
    function control(labelText, value, type, onChange) {
      const wrap = document.createElement("label");
      wrap.className = "cms-form-builder-control cms-form-builder-wide";
      const label = document.createElement("span");
      label.textContent = labelText;
      const input = document.createElement(type === "textarea" ? "textarea" : "input");
      if (type !== "textarea") input.type = type || "text";
      input.value = value == null ? "" : String(value);
      input.addEventListener("input", () => onChange(input.value));
      wrap.append(label, input);
      return wrap;
    }
    function render() {
      list.replaceChildren();
      rows.forEach((row, index) => {
        const item = document.createElement("article");
        item.className = "cms-form-builder-item";
        const top = document.createElement("div");
        top.className = "cms-form-builder-item-head";
        const itemTitle = document.createElement("strong");
        itemTitle.textContent = "QUESTION " + String(index + 1).padStart(2, "0");
        const actions = document.createElement("div");
        actions.className = "cms-form-builder-item-actions";
        [["↑", index > 0, () => { [rows[index - 1], rows[index]] = [rows[index], rows[index - 1]]; render(); }],
         ["↓", index < rows.length - 1, () => { [rows[index + 1], rows[index]] = [rows[index], rows[index + 1]]; render(); }],
         ["Remove", true, () => { rows.splice(index, 1); render(); }]].forEach(([label, enabled, action]) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.disabled = !enabled;
          button.addEventListener("click", action);
          actions.appendChild(button);
        });
        top.append(itemTitle, actions);
        const grid = document.createElement("div");
        grid.className = "cms-form-builder-grid";
        grid.append(
          control("Question", row.question, "text", value => { row.question = value; sync(); }),
          control("Answer", row.answer, "textarea", value => { row.answer = value; sync(); })
        );
        item.append(top, grid);
        list.appendChild(item);
      });
      sync();
    }
    add.addEventListener("click", () => {
      rows.push({ question: "", answer: "" });
      render();
      const inputs = list.querySelectorAll("input, textarea");
      const last = inputs[inputs.length - 2];
      if (last) last.focus();
    });
    render();
  }


  function serializeFields(def, root, editing) {
    const payload = {};
    for (const field of def.fields) {
      const node = $(`[data-cms-field="${field.key}"]`, root);
      if (!node || node.disabled) continue;
      if (field.type === "boolean") payload[field.key] = node.checked;
      else if (field.type === "number") {
        payload[field.key] = node.value.trim() === "" ? null : (field.integer ? Number.parseInt(node.value, 10) : Number(node.value));
      } else if (field.type === "json") {
        try { payload[field.key] = JSON.parse(node.value || (field.default || "{}")); }
        catch { throw new Error('Field "' + field.label + '" must contain valid JSON.'); }
      } else if (field.type === "tags") {
        payload[field.key] = node.value.split(/[\n,]/).map(item => item.trim()).filter(Boolean);
      } else if (field.type === "date") {
        const day = node.value.trim();
        payload[field.key] = !day ? null
          : (node.dataset.cmsOriginal && node.dataset.cmsOriginal.slice(0, 10) === day)
            ? node.dataset.cmsOriginal : day + "T00:00:00.000Z";
      } else {
        payload[field.key] = field.nullable && node.value.trim() === "" ? null : node.value.trim();
      }
    }
    if (!editing) {
      for (const key of def.keys) {
        const node = $(`[data-cms-field="${key}"]`, root);
        if (node && !node.disabled && payload[key] === undefined) payload[key] = node.value.trim();
      }
    }
    return payload;
  }

  // Phase 2 Content workspace: related records edit inline with their parent.
  // Payloads go through the same /api/admin-cms endpoints and field order as
  // the standalone collections, so saved shapes are byte-identical.
  let relatedForm = null; // { resource, keyValue|null } open inline package/add-on form

  function producerName(id) {
    return (state.data.producers || []).find(row => row.producer_id === id)?.display_name || id;
  }

  function renderRelated() {
    const host = $("#cmsRelated");
    if (!host) return;
    relatedDirty = false;
    host.innerHTML = "";
    // Legal/Form task flow shows guidance even for a not-yet-saved record.
    if (state.resource === "tos_versions") { host.innerHTML = tosSectionsHtml(); return; }
    if (state.resource === "commission_forms") { host.innerHTML = formVersionsHtml(); return; }
    if (!state.editing) return;
    if (state.resource === "works") host.innerHTML = creditsHtml(state.editing.work_id);
    else if (state.resource === "services") {
      host.innerHTML = relatedListHtml("service_packages", "Packages", state.editing.service_id)
        + relatedListHtml("service_addons", "Add-ons", state.editing.service_id);
    }
  }

  // Terms editor: its sections inline. Edit/Add reuse the tos_sections
  // resource/editor (switch + open), so payloads stay identical.
  function tosSectionsHtml() {
    if (!state.editing) {
      return `<section class="cms-related-section" aria-label="Terms sections">
        <div class="cms-related-head"><h4>Sections</h4></div>
        <p class="cms-legal-guidance">Save this draft Terms version first, then add its sections here. Nothing is public until you publish.</p>
      </section>`;
    }
    const version = state.editing;
    const sections = (state.data.tos_sections || []).filter(row => row.tos_version_id === version.tos_version_id)
      .slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    const locked = version.status !== "draft";
    const guidance = version.status === "draft"
      ? "Draft: edit the sections below, then use Publish on this version in the list. Publishing locks this version."
      : version.status === "published"
        ? "Published versions are locked. Use “New version” in the list to create an editable draft copy."
        : "Archived versions are not shown publicly. Create a new draft version to make changes.";
    const rows = sections.map(row => `<div class="cms-related-row">
        <strong>${escapeHtml(row.heading || row.section_key)}</strong>
        <small>${escapeHtml(row.section_key)}</small>
        <button class="btn alt" type="button" data-legal-edit-section="${escapeHtml(row.tos_section_id)}" ${locked ? "disabled" : ""}>Edit section</button>
      </div>`).join("");
    return `<section class="cms-related-section" aria-label="Terms sections">
      <div class="cms-related-head"><h4>Sections</h4><span>${sections.length} in v${escapeHtml(version.version_number)}</span>
      <button class="btn alt" type="button" data-legal-add-section ${locked ? "disabled" : ""}>＋ Add section</button></div>
      <p class="cms-legal-guidance">${escapeHtml(guidance)}</p>
      ${rows || '<p class="cms-related-empty">No sections yet. Add at least one complete section before publishing.</p>'}
    </section>`;
  }

  // Commission form editor: its versions inline + create-draft action
  // reusing createNextVersion. Edit reuses commission_form_versions editor.
  function formVersionsHtml() {
    if (!state.editing) {
      return `<section class="cms-related-section" aria-label="Form versions">
        <div class="cms-related-head"><h4>Versions</h4></div>
        <p class="cms-legal-guidance">Save this commission form first, then create a draft version here to build its fields. The public site keeps using its built-in static form until a version is published.</p>
      </section>`;
    }
    const form = state.editing;
    const versions = (state.data.commission_form_versions || []).filter(row => row.form_id === form.form_id)
      .slice().sort((a, b) => Number(b.version_number) - Number(a.version_number));
    const rows = versions.map(row => `<div class="cms-related-row">
        <strong>Version ${escapeHtml(row.version_number)}</strong>
        <span class="cms-status" data-status="${escapeHtml(row.status)}">${escapeHtml(row.status === "published" ? "Live" : row.status)}</span>
        <button class="btn alt" type="button" data-legal-edit-form-version="${escapeHtml(row.form_version_id)}" ${row.status === "published" ? "disabled" : ""}>Edit version</button>
      </div>`).join("");
    return `<section class="cms-related-section" aria-label="Form versions">
      <div class="cms-related-head"><h4>Versions</h4><span>${versions.length} for this form</span>
      <button class="btn alt" type="button" data-legal-create-draft-version>＋ Create draft version</button></div>
      <p class="cms-legal-guidance">Create a draft version, build its fields, then publish it from the Form versions list. Published versions are locked.</p>
      ${rows || '<p class="cms-related-empty">No version yet — the public site uses its built-in static commission form until you publish one.</p>'}
    </section>`;
  }

  function creditsHtml(workId) {
    const credits = (state.data.work_producers || []).filter(row => row.work_id === workId)
      .slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    const credited = new Set(credits.map(row => row.producer_id));
    const available = (state.data.producers || []).filter(row => !credited.has(row.producer_id));
    const rows = credits.map(row => `<div class="cms-related-row" data-credit="${escapeHtml(row.producer_id)}">
        <strong>${escapeHtml(producerName(row.producer_id))}</strong>
        <label>Role <input type="text" data-credit-role value="${escapeHtml(row.credit_role || "Producer")}"></label>
        <label>Order <input type="number" step="1" min="0" data-credit-order value="${escapeHtml(row.display_order ?? 0)}"></label>
        <button class="btn alt" type="button" data-credit-save>Save credit</button>
        <button class="btn alt" type="button" data-credit-remove>Remove</button>
      </div>`).join("");
    const add = available.length ? `<div class="cms-related-row cms-related-add">
        <label>Producer <select data-credit-new-producer>${available.map(row => `<option value="${escapeHtml(row.producer_id)}">${escapeHtml(row.display_name || row.producer_id)}</option>`).join("")}</select></label>
        <label>Role <input type="text" data-credit-new-role value="Producer"></label>
        <label>Order <input type="number" step="1" min="0" data-credit-new-order value="${credits.length}"></label>
        <button class="btn" type="button" data-credit-add>Add credit</button>
      </div>` : (state.data.producers || []).length
        ? '<p class="cms-related-empty">Every producer is already credited on this work.</p>'
        : '<p class="cms-related-empty">No producer yet — a credit needs a producer first.</p>'
          + '<button class="btn alt cms-relation-create" type="button" data-cms-relation-create="producers">＋ Create producer first</button>';
    return `<section class="cms-related-section" aria-label="Work credits">
      <div class="cms-related-head"><h4>Credits</h4><span>${credits.length} credited</span></div>
      ${rows || '<p class="cms-related-empty">No credits yet. Add the producers who made this work.</p>'}${add}
    </section>`;
  }

  function relatedListHtml(resource, label, serviceId) {
    const def = byId(resource);
    const rows = (state.data[resource] || []).filter(row => row.service_id === serviceId)
      .slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    const key = def.keys[0];
    const list = rows.map(row => {
      const open = relatedForm && relatedForm.resource === resource && String(relatedForm.keyValue) === String(row[key]);
      return `<div class="cms-related-row" data-related-row="${escapeHtml(row[key])}">
        <strong>${escapeHtml(def.title(row))}</strong>
        <span class="cms-status" data-status="${row.is_active ? "active" : "inactive"}">${row.is_active ? "Active" : "Inactive"}</span>
        <small>${escapeHtml(def.subtitle(row))}</small>
        <button class="btn alt" type="button" data-related-edit="${resource}" data-related-key="${escapeHtml(row[key])}">${open ? "Close" : "Edit"}</button>
        <button class="btn alt" type="button" data-related-archive="${resource}" data-related-key="${escapeHtml(row[key])}">Archive</button>
      </div>${open ? relatedFormHtml(resource, row) : ""}`;
    }).join("");
    const adding = relatedForm && relatedForm.resource === resource && relatedForm.keyValue === null;
    return `<section class="cms-related-section" aria-label="${escapeHtml(label)}">
      <div class="cms-related-head"><h4>${escapeHtml(label)}</h4><span>${rows.length} for this service</span>
      <button class="btn alt" type="button" data-related-add="${resource}">${adding ? "Close" : "＋ Add " + def.noun}</button></div>
      ${list || '<p class="cms-related-empty">None yet for this service.</p>'}
      ${adding ? relatedFormHtml(resource, null) : ""}
    </section>`;
  }

  function relatedFormHtml(resource, record) {
    const def = byId(resource);
    const preset = record || { service_id: state.editing.service_id };
    const fields = fieldsHtml(def, preset, Boolean(record), "rel-" + resource + "-");
    return `<div class="cms-related-form" data-related-form="${resource}">
      <div class="cms-editor-fields">${fields}</div>
      <div class="cms-editor-actions">
        <button class="btn alt" type="button" data-related-cancel>Cancel</button>
        <button class="btn" type="button" data-related-save="${resource}">${record ? "Save " + def.noun : "Add " + def.noun}</button>
      </div>
    </div>`;
  }

  async function refreshRelated(message) {
    await loadData();
    renderRelated();
    refreshDirty();
    placeEditorUnderTarget();
    if (message) setNotice(message, "success");
  }

  async function relatedAction(event) {
    const host = $("#cmsRelated");
    if (!host || !state.editing) return;
    const workId = state.editing.work_id;
    const serviceId = state.editing.service_id;
    try {
      const creditAdd = event.target.closest("[data-credit-add]");
      const creditSave = event.target.closest("[data-credit-save]");
      const creditRemove = event.target.closest("[data-credit-remove]");
      const relAdd = event.target.closest("[data-related-add]");
      const relEdit = event.target.closest("[data-related-edit]");
      const relArchive = event.target.closest("[data-related-archive]");
      const relSave = event.target.closest("[data-related-save]");
      const relCancel = event.target.closest("[data-related-cancel]");
      const legalEditSection = event.target.closest("[data-legal-edit-section]");
      const legalAddSection = event.target.closest("[data-legal-add-section]");
      const legalEditFormVersion = event.target.closest("[data-legal-edit-form-version]");
      const legalCreateDraft = event.target.closest("[data-legal-create-draft-version]");
      if (legalEditSection || legalAddSection || legalEditFormVersion || legalCreateDraft) {
        if (!confirmLeaveIfDirty()) return;
        if (legalEditSection) {
          const section = (state.data.tos_sections || []).find(row => String(row.tos_section_id) === legalEditSection.dataset.legalEditSection);
          if (section) switchResource("tos_sections", section);
        } else if (legalAddSection) {
          switchResource("tos_sections", null, { tos_version_id: state.editing.tos_version_id });
          setNotice("Add the section, save it, then return to Terms of Service to publish the draft.", "info");
        } else if (legalEditFormVersion) {
          const version = (state.data.commission_form_versions || []).find(row => String(row.form_version_id) === legalEditFormVersion.dataset.legalEditFormVersion);
          if (version) switchResource("commission_form_versions", version);
        } else if (legalCreateDraft) {
          const index = (state.data.commission_forms || []).findIndex(row => row.form_id === state.editing.form_id);
          if (index >= 0) await createNextVersion(index);
        }
      } else if (creditAdd) {
        await api("work_producers", "POST", {
          work_id: workId,
          producer_id: $("[data-credit-new-producer]", host).value,
          credit_role: $("[data-credit-new-role]", host).value.trim() || "Producer",
          display_order: Number.parseInt($("[data-credit-new-order]", host).value, 10) || 0
        });
        await refreshRelated("Credit added.");
      } else if (creditSave) {
        const row = creditSave.closest("[data-credit]");
        await api("work_producers", "PATCH", {
          credit_role: $("[data-credit-role]", row).value.trim() || "Producer",
          display_order: Number.parseInt($("[data-credit-order]", row).value, 10) || 0
        }, { work_id: workId, producer_id: row.dataset.credit });
        await refreshRelated("Credit saved.");
      } else if (creditRemove) {
        const row = creditRemove.closest("[data-credit]");
        if (!window.confirm("Are you sure you want to remove this producer credit?")) return;
        await api("work_producers", "DELETE", {}, { work_id: workId, producer_id: row.dataset.credit });
        await refreshRelated("Credit link removed.");
      } else if (relAdd) {
        const resource = relAdd.dataset.relatedAdd;
        relatedForm = relatedForm && relatedForm.resource === resource && relatedForm.keyValue === null
          ? null : { resource, keyValue: null };
        renderRelated();
      } else if (relEdit) {
        const resource = relEdit.dataset.relatedEdit;
        const keyValue = relEdit.dataset.relatedKey;
        relatedForm = relatedForm && relatedForm.resource === resource && String(relatedForm.keyValue) === String(keyValue)
          ? null : { resource, keyValue };
        renderRelated();
      } else if (relCancel) {
        relatedForm = null;
        renderRelated();
      } else if (relArchive) {
        const resource = relArchive.dataset.relatedArchive;
        const def = byId(resource);
        if (!window.confirm("Are you sure you want to archive this " + def.noun + "?")) return;
        await api(resource, "DELETE", {}, { [def.keys[0]]: relArchive.dataset.relatedKey });
        relatedForm = null;
        await refreshRelated("Record archived. Its data remains in the database.");
      } else if (relSave) {
        const resource = relSave.dataset.relatedSave;
        const def = byId(resource);
        const form = relSave.closest("[data-related-form]");
        const editing = relatedForm && relatedForm.keyValue !== null
          ? (state.data[resource] || []).find(row => String(row[def.keys[0]]) === String(relatedForm.keyValue))
          : null;
        const payload = serializeFields(def, form, Boolean(editing));
        for (const field of def.fields.filter(item => item.required)) {
          const node = $(`[data-cms-field="${field.key}"]`, form);
          if (!node || !String(node.value || "").trim()) {
            setNotice("Please complete " + field.label + ".", "error");
            focusField(node);
            return;
          }
        }
        relSave.disabled = true;
        if (editing) await api(resource, "PATCH", payload, { [def.keys[0]]: editing[def.keys[0]] });
        else await api(resource, "POST", payload);
        relatedForm = null;
        await refreshRelated(def.noun[0].toUpperCase() + def.noun.slice(1) + " saved successfully.");
      }
      refreshDirty();
    } catch (error) {
      setNotice(error.message, "error");
      renderRelated();
      refreshDirty();
    }
  }

  // Switch collection and open its editor (legal flow / create-first reuse).
  // Caller confirms leaving a dirty editor first when needed.
  function switchResource(resource, record = null, preset = null) {
    closeEditor();
    const searchBox = $("#cmsSearch");
    if (searchBox) searchBox.value = "";
    state.resource = resource;
    renderRecords();
    openEditor(record, preset);
  }

  function openEditor(record = null, preset = null) {
    const def = activeDefinition();
    const values = record || preset || {};
    state.editing = record ? { ...record } : null;
    state.editorTarget = record ? Object.fromEntries(def.keys.map(key => [key, record[key]])) : null;
    $("#cmsEditorTitle").textContent = record ? "Edit " + def.noun : "Add " + def.noun;
    const saveButton = $("#cmsSaveRecord");
    if (saveButton) saveButton.textContent = "Save record";
    $("#cmsEditorFields").innerHTML = fieldsHtml(def, values, Boolean(record));
    if (state.resource === "commission_form_versions") initCommissionFormBuilder();
    if (state.resource === "producers") {
      initKeyValueBuilder("social_links", { title: "Social links", hint: "Add each platform with its profile link.", itemLabel: "LINK", keyLabel: "Platform", valueLabel: "Profile link", valueType: "url", addLabel: "+ Add link" });
      initKeyValueBuilder("equipment", { title: "Equipment", hint: "Add each item with its detail, for example DAW → FL Studio.", itemLabel: "ITEM", keyLabel: "Item", valueLabel: "Detail", addLabel: "+ Add item" });
      initKeyValueBuilder("appearance", { title: "Appearance settings", hint: "Optional display settings for this producer. Leave empty unless you need a specific override.", itemLabel: "SETTING", keyLabel: "Setting", valueLabel: "Value", addLabel: "+ Add setting" });
    }
    if (state.resource === "works") initKeyValueBuilder("metadata", { title: "Additional metadata", hint: "Optional extra data for this work. Leave empty unless you need it.", itemLabel: "ENTRY", keyLabel: "Key", valueLabel: "Value", addLabel: "+ Add entry" });
    if (state.resource === "services") initQaBuilder();
    if (record && ["service_packages","service_addons"].includes(state.resource)) {
      $("#cmsEditorMeta").textContent = "Record ID: " + record[def.keys[0]];
    } else {
      $("#cmsEditorMeta").textContent = record ? def.keys.map(key => key + ": " + record[key]).join(" · ") : "New record";
    }
    const badge = $("#cmsEditorBadge");
    if (badge) {
      const status = record ? def.status(record) : "";
      badge.hidden = !record;
      badge.textContent = status === "Published" ? "Live" : status;
      badge.dataset.status = String(status).toLowerCase().replace(/[^a-z]+/g, "-");
    }
    relatedForm = null;
    renderRelated();
    $("#cmsEditor").classList.remove("hidden");
    placeEditorUnderTarget();
    resetDirtyBaseline();
    if (window.innerWidth <= 1080) $("#cmsEditor").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function serializeEditor() {
    const def = activeDefinition();
    const payload = {};
    for (const field of def.fields) {
      const node = $(`[data-cms-field="${field.key}"]`, $("#cmsEditorFields"));
      if (!node || node.disabled) continue;
      if (field.type === "boolean") payload[field.key] = node.checked;
      else if (field.type === "number") {
        payload[field.key] = node.value.trim() === "" ? null : (field.integer ? Number.parseInt(node.value, 10) : Number(node.value));
      } else if (field.type === "json") {
        try { payload[field.key] = JSON.parse(node.value || (field.default || "{}")); }
        catch { throw new Error('Field "' + field.label + '" must contain valid JSON.'); }
      } else if (field.type === "tags") {
        payload[field.key] = node.value.split(/[\n,]/).map(item => item.trim()).filter(Boolean);
      } else if (field.type === "date") {
        const day = node.value.trim();
        payload[field.key] = !day ? null
          : (node.dataset.cmsOriginal && node.dataset.cmsOriginal.slice(0, 10) === day)
            ? node.dataset.cmsOriginal : day + "T00:00:00.000Z";
      } else {
        payload[field.key] = field.nullable && node.value.trim() === "" ? null : node.value.trim();
      }
    }
    if (!state.editing) {
      for (const key of def.keys) {
        const node = $(`[data-cms-field="${key}"]`, $("#cmsEditorFields"));
        if (node && !node.disabled) payload[key] = node.value.trim();
      }
    }
    // Legacy video link is read-only: saving a work must never clear
    // or change the old video_url, whatever the editor rendered.
    if (def.id === "works" && state.editing) {
      payload.video_url = state.editing.video_url ?? "";
    }
    return payload;
  }

  async function saveEditor() {
    const def = activeDefinition();
    let payload;
    try { payload = serializeEditor(); }
    catch (error) { setNotice(error.message, "error"); return; }
    for (const field of def.fields.filter(item => item.required)) {
      const node = $(`[data-cms-field="${field.key}"]`, $("#cmsEditorFields"));
      if (!node || !String(node.value || "").trim()) {
        setNotice("Please complete " + field.label + ".", "error");
        focusField(node);
        return;
      }
    }
    const saveButton = $("#cmsSaveRecord");
    saveButton.disabled = true;
    saveButton.textContent = "Saving…";
    try {
      if (state.editing) {
        const keys = Object.fromEntries(def.keys.map(key => [key, state.editing[key]]));
        await api(state.resource, "PATCH", payload, keys);
      } else {
        await api(state.resource, "POST", payload);
      }
      setDirty(false, true); // saved: closing must not ask to confirm
      closeEditor();
      await loadData();
      setNotice(def.noun[0].toUpperCase() + def.noun.slice(1) + " saved successfully.", "success");
    } catch (error) {
      setNotice(error.message, "error");
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "Save record";
    }
  }

  async function archiveRecord(index) {
    const def = activeDefinition();
    const record = activeRecords()[index];
    if (!record) return;
    const action = state.resource === "work_producers" ? "remove this producer credit" : "archive this " + def.noun;
    if (!window.confirm("Are you sure you want to " + action + "?")) return;
    const keys = Object.fromEntries(def.keys.map(key => [key, record[key]]));
    try {
      await api(state.resource, "DELETE", {}, keys);
      closeEditor();
      await loadData();
      setNotice(state.resource === "work_producers" ? "Credit link removed." : "Record archived. Its data remains in the database.", "success");
    } catch (error) {
      setNotice(error.message, "error");
    }
  }

  async function createNextVersion(index) {
    const record = activeRecords()[index];
    if (!record) return;
    try {
      if (state.resource === "tos_versions") {
        const siblings = (state.data.tos_versions || []).filter(row => row.service_id === record.service_id);
        const version = Math.max(0, ...siblings.map(row => Number(row.version_number) || 0)) + 1;
        const created = await api("tos_versions", "POST", {
          service_id: record.service_id || null, version_number: version, title: record.title || "Terms of Service",
          agreement_text: record.agreement_text || "I have read and agree to the Terms of Service.", status: "draft"
        });
        const next = created.data;
        const sections = (state.data.tos_sections || []).filter(row => row.tos_version_id === record.tos_version_id);
        for (const section of sections) {
          await api("tos_sections", "POST", {
            tos_version_id: next.tos_version_id, section_key: section.section_key, heading: section.heading,
            content_markdown: section.content_markdown || "", display_order: section.display_order || 0
          });
        }
        await loadData();
        state.resource = "tos_versions";
        renderRecords();
        const draft = (state.data.tos_versions || []).find(row => row.tos_version_id === next.tos_version_id);
        if (draft) openEditor(draft);
        setNotice("Draft Terms v" + version + " created with a copy of the previous sections. Edit the draft sections below, then publish.", "success");
      } else {
        const siblings = (state.data.commission_form_versions || []).filter(row => row.form_id === record.form_id);
        const version = Math.max(0, ...siblings.map(row => Number(row.version_number) || 0)) + 1;
        const latest = siblings.slice().sort((a,b) => Number(b.version_number)-Number(a.version_number))[0];
        const created = await api("commission_form_versions", "POST", {
          form_id: record.form_id, version_number: version, status: "draft",
          schema: latest?.schema || JSON.parse(byId("commission_form_versions").fields.find(field => field.key === "schema").default)
        });
        await loadData();
        state.resource = "commission_form_versions";
        renderRecords();
        const draft = (state.data.commission_form_versions || []).find(row =>
          row.form_version_id === created.data?.form_version_id
          || (row.form_id === record.form_id && Number(row.version_number) === version));
        if (draft) openEditor(draft);
        setNotice("Draft form v" + version + " created. Build its fields below, then publish it when ready.", "success");
      }
    } catch (error) { setNotice(error.message, "error"); }
  }

  async function publishVersion(index) {
    const record = activeRecords()[index];
    if (!record || record.status !== "draft") return;
    const resource = state.resource;
    const versions = state.data[resource] || [];
    if (resource === "tos_versions") {
      if (record.effective_at && Date.parse(record.effective_at) > Date.now()) {
        setNotice("This Terms version has a future effective date. Publish it when that date arrives.", "error");
        return;
      }
      const sections = (state.data.tos_sections || []).filter(row => row.tos_version_id === record.tos_version_id);
      if (!sections.length || sections.some(row => !String(row.content_markdown || "").trim())) {
        setNotice("Add at least one complete Terms section before publishing.", "error");
        return;
      }
    } else {
      const fields = record.schema?.fields;
      const allowed = ["text","textarea","select","checkbox","email","url","number","date"];
      if (!Array.isArray(fields) || !fields.length) { setNotice("Add at least one form field before publishing.", "error"); return; }
      const ids = new Set();
      for (const field of fields) {
        if (!field || !/^[a-z][a-zA-Z0-9_-]{0,39}$/.test(field.id || "") || ["form_version_id","service_id","tos_version_id","tos_accepted","answers","website"].includes(field.id) || !String(field.label || "").trim() || !allowed.includes(field.type)) {
          setNotice("Each form field needs a valid ID, label, and supported type.", "error"); return;
        }
        if (ids.has(field.id)) { setNotice("Form field IDs must be unique.", "error"); return; }
        ids.add(field.id);
        if (field.required !== undefined && typeof field.required !== "boolean") { setNotice("Required flags must be true or false.", "error"); return; }
        if (field.type === "select" && (!Array.isArray(field.options) || !field.options.length || field.options.some(option => typeof option !== "string" || !option.trim()))) {
          setNotice("Every select field needs at least one text option.", "error"); return;
        }
      }
      const systemKeys = ["name","contact","license","character"];
      const systems = new Set(fields.map(field => field.system));
      if (systemKeys.some(key => !systems.has(key))) {
        setNotice("The form must include fields connected to: name, contact, license, and character.", "error"); return;
      }
    }
    const scope = resource === "tos_versions" ? row => row.service_id === record.service_id : row => row.form_id === record.form_id;
    const current = versions.find(row => row.status === "published" && scope(row));
    try {
      if (current) {
        const key = resource === "tos_versions" ? { tos_version_id: current.tos_version_id } : { form_version_id: current.form_version_id };
        await api(resource, "PATCH", { status: "archived" }, key);
      }
      const key = resource === "tos_versions" ? { tos_version_id: record.tos_version_id } : { form_version_id: record.form_version_id };
      await api(resource, "PATCH", { status: "published", published_at: new Date().toISOString(), ...(resource === "tos_versions" && !record.effective_at ? { effective_at: new Date().toISOString() } : {}) }, key);
      await loadData();
      setNotice("Version published successfully. Previous published version archived.", "success");
    } catch (error) {
      if (current) {
        const key = resource === "tos_versions" ? { tos_version_id: current.tos_version_id } : { form_version_id: current.form_version_id };
        await api(resource, "PATCH", { status: "published" }, key).catch(() => {});
      }
      setNotice(error.message, "error");
    }
  }

  function bindEvents() {
    $("#cmsResourceNav").addEventListener("click", event => {
      const button = event.target.closest("[data-cms-resource]");
      if (!button) return;
      if (state.resource !== button.dataset.cmsResource) {
        if (!confirmLeaveIfDirty()) return;
        closeEditor();
        const searchBox = $("#cmsSearch");
        if (searchBox) searchBox.value = "";
      }
      state.resource = button.dataset.cmsResource;
      renderRecords();
    });
    $("#cmsRecords").addEventListener("click", event => {
      const edit = event.target.closest("[data-cms-edit]");
      const archive = event.target.closest("[data-cms-archive]");
      const publish = event.target.closest("[data-cms-publish]");
      const nextVersion = event.target.closest("[data-cms-next-version]");
      const emptyAdd = event.target.closest("[data-cms-empty-add]");
      const emptyResource = event.target.closest("[data-cms-empty-resource]");
      if (emptyAdd) { if (confirmLeaveIfDirty()) openEditor(); return; }
      if (emptyResource) {
        if (confirmLeaveIfDirty()) switchResource(emptyResource.dataset.cmsEmptyResource);
        return;
      }
      if (edit) { if (confirmLeaveIfDirty()) openEditor(activeRecords()[Number(edit.dataset.cmsEdit)]); }
      if (archive) { if (confirmLeaveIfDirty()) archiveRecord(Number(archive.dataset.cmsArchive)); }
      if (publish) publishVersion(Number(publish.dataset.cmsPublish));
      if (nextVersion) { if (confirmLeaveIfDirty()) createNextVersion(Number(nextVersion.dataset.cmsNextVersion)); }
    });
    $("#cmsAddRecord").addEventListener("click", () => { if (confirmLeaveIfDirty()) openEditor(); });
    $("#cmsEditor").addEventListener("click", event => {
      const create = event.target.closest("[data-cms-relation-create]");
      if (!create) {
        // Builder add/remove/move buttons sync the raw JSON before this
        // bubbled handler runs, so dirty state can be recomputed here.
        if (event.target.closest(".cms-form-builder button")) refreshDirty();
        return;
      }
      event.preventDefault();
      const target = create.dataset.cmsRelationCreate;
      if (!definitions.some(def => def.id === target)) return;
      if (!window.confirm("Leave this unsaved record and create a new " + byId(target).noun + " first? Unsaved changes here will be lost.")) return;
      switchResource(target);
      setNotice(target === "tos_versions"
        ? "Create and save the draft Terms version first, then return to add its sections."
        : "Create and save the " + byId(target).noun + " first, then come back to finish this record.", "info");
    });
    // Auto-suggest ID/slug/section_key for new records until manually edited;
    // any editor input also recomputes dirty state (builders sync raw first).
    $("#cmsEditor").addEventListener("input", event => {
      if (event.target.closest?.("#cmsRelated")) relatedDirty = true;
      const node = event.target.closest?.("[data-cms-field]");
      if (node) {
        const form = node.closest("[data-related-form]");
        const def = form ? byId(form.dataset.relatedForm) : activeDefinition();
        const isNew = form ? Boolean(relatedForm && relatedForm.keyValue === null) : !state.editing;
        if (isNew) {
          if (autoTargetKeys(def).includes(node.dataset.cmsField)) node.dataset.cmsManual = "1";
          else suggestAutoFields(def, form || $("#cmsEditorFields"));
        }
      }
      refreshDirty();
    });
    $("#cmsEditor").addEventListener("change", event => {
      if (event.target.closest?.("#cmsRelated")) relatedDirty = true;
      refreshDirty();
    });
    $("#cmsRelated")?.addEventListener("click", relatedAction);
    const closeEditorAction = () => { if (confirmLeaveIfDirty()) closeEditor(); };
    // Console owns the single Cancel; guard both ids so removing one is safe.
    $("#cmsCancelEdit")?.addEventListener("click", closeEditorAction);
    $("#cmsCancelEditBottom")?.addEventListener("click", closeEditorAction);
    $("#cmsSaveRecord")?.addEventListener("click", saveEditor);
    const saveButton = $("#cmsSaveRecord");
    if (saveButton) saveButton.textContent = "Save record";
    $("#cmsRefresh").addEventListener("click", loadData);
    $("#cmsSearch").addEventListener("input", renderRecords);
    // One upload path for the Upload dropdown and the Works dropzone:
    // MP3 preview (max 15 MB, works-preview) or cover image (max 10 MB).
    async function handleCmsUpload(file, key, isAudio, category, scope) {
      const status = $("[data-upload-status='" + key + "']", scope);
      const field = $("[data-cms-field='" + key + "']", scope);
      if (status) status.textContent = isAudio ? "Uploading MP3 preview…" : "Uploading cover…";
      try {
        let url;
        if (isAudio) {
          if (typeof window.uploadAdminAudio !== "function") throw new Error("Audio upload is unavailable. Reload the admin dashboard.");
          url = await window.uploadAdminAudio(file, "works-preview");
        } else {
          if (typeof window.uploadAdminImage !== "function") throw new Error("Image upload is unavailable. Reload the admin dashboard.");
          url = await window.uploadAdminImage(file, category);
        }
        if (field) field.value = url;
        if (status) status.textContent = "Uploaded, not live yet — save this record";
        refreshDirty();
      } catch (error) {
        if (status) status.textContent = error.message;
        setNotice(error.message, "error");
      }
    }
    $("#cmsEditor").addEventListener("change", async event => {
      const input = event.target.closest("[data-cms-upload]");
      const file = input?.files?.[0];
      if (!file) return;
      const scope = input.closest("[data-related-form]") || $("#cmsEditorFields");
      input.disabled = true;
      try {
        await handleCmsUpload(file, input.dataset.cmsUpload,
          input.dataset.uploadKind === "audio", input.dataset.uploadCategory, scope);
      } finally {
        input.disabled = false;
        input.value = "";
      }
    });
    $("#cmsEditor").addEventListener("dragover", event => {
      const drop = event.target.closest("[data-works-dropzone]");
      if (!drop) return;
      event.preventDefault();
      drop.classList.add("is-dragover");
    });
    $("#cmsEditor").addEventListener("dragleave", event => {
      const drop = event.target.closest("[data-works-dropzone]");
      if (drop && !drop.contains(event.relatedTarget)) drop.classList.remove("is-dragover");
    });
    $("#cmsEditor").addEventListener("drop", event => {
      const drop = event.target.closest("[data-works-dropzone]");
      if (!drop) return;
      event.preventDefault();
      drop.classList.remove("is-dragover");
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      const scope = $("#cmsEditorFields");
      if (/\.mp3$/i.test(file.name) || file.type === "audio/mpeg") {
        handleCmsUpload(file, "audio_url", true, null, scope);
      } else if (/^image\/(jpeg|png|webp|avif)$/i.test(file.type)) {
        handleCmsUpload(file, "cover_image_url", false, "portfolio", scope);
      } else {
        setNotice("Drop an MP3 preview (max 15 MB) or a cover image (JPG, PNG, WebP or AVIF, max 10 MB).", "error");
      }
    });
  }

  function init() {
    const root = $("#cmsPanel");
    if (!root || root.dataset.initialized) return;
    root.dataset.initialized = "true";
    window.__pvCmsDirty = false;
    bindEvents();
    renderResources();
    document.addEventListener("admin-dashboard-loaded", () => {
      if (!$("#dashboard")?.classList.contains("hidden") && !state.loaded) loadData();
    });
    $("[data-tab='cms']")?.addEventListener("click", () => {
      if (!state.loaded) loadData();
    });
    if (!$("#dashboard")?.classList.contains("hidden")) loadData();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();