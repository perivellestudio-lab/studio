(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const state = { data: {}, resource: "works", editing: null, editorTarget: null, loading: false, loaded: false };
  // Stage 5 (Portfolio & Services + Producers): display-only view state.
  // Filters/sort/view never change payloads or record identity (edit and
  // archive keep using the original index into state.data[resource]).
  const CONTENT_RESOURCES = ["works", "categories", "services", "service_packages", "service_addons", "producers", "work_producers"];
  const SECTION_TABS = {
    works: [["works", "Works"], ["categories", "Categories"]],
    categories: [["works", "Works"], ["categories", "Categories"]],
    services: [["services", "Services"], ["service_packages", "Packages"], ["service_addons", "Add-ons"]],
    service_packages: [["services", "Services"], ["service_packages", "Packages"], ["service_addons", "Add-ons"]],
    service_addons: [["services", "Services"], ["service_packages", "Packages"], ["service_addons", "Add-ons"]],
    producers: [["producers", "Producers"], ["work_producers", "Work credits"]],
    work_producers: [["producers", "Producers"], ["work_producers", "Work credits"]]
  };
  const SECTION_COPY = {
    works: ["Portfolio", "Works with cover, category, credits and preview. Categories live here, inside Portfolio."],
    categories: ["Portfolio · Categories", "Portfolio categories. Empty categories are hidden on Works."],
    services: ["Services", "Prices in USD. Packages and add-ons are edited inside each service."],
    service_packages: ["Services · Packages", "All packages across services. They can also be edited inside their service."],
    service_addons: ["Services · Add-ons", "All add-ons across services. They can also be edited inside their service."],
    producers: ["Producers", "Studio team members and the works they are credited on."],
    work_producers: ["Producers · Work credits", "Producer credits per work. They can also be edited inside each work."]
  };
  const view = { worksMode: "grid", status: "all", category: "all", producer: "all", featuredOnly: false, sort: "order" };
  try { if (localStorage.getItem("pv_admin_works_view") === "list") view.worksMode = "list"; } catch {}
  // R-08/R-09/R-10 (Stage 5 correction): upload pending state, save lock
  // and related-draft preservation. All state is in-memory only; no new
  // endpoint, payload, storage policy or autosave is introduced.
  let cmsSaving = false;
  let cmsSavingDepth = 0;
  const lockedControls = new Map(); // node -> disabled state before lock
  let editorSession = 0; // increments on every open/close: stale uploads die
  const pendingUploads = new Map(); // session|scope|field -> upload entry
  let uploadSeq = 0;
  const uploadedUnsaved = new Map(); // session|field -> uploaded URL
  const savedUploads = new Map(); // record identity|field -> saved URL
  const relatedDrafts = new Map(); // draft key -> unsaved related draft
  let staleAfterWrite = false;
  let lastLoadError = "";
  let loadPromise = null;
  let loadEpoch = 0; // writeEpoch captured when the in-flight GET started
  let writeEpoch = 0; // bumped by every post-write refresh request
  let queuedLoad = null; // GET queued behind a pre-write GET (F-1)
  let queuedLoadOptions = null;

  function editorIdentity(resource = state.resource, record = state.editing, payload = null) {
    const def = byId(resource);
    const source = record || payload || {};
    const parts = def.keys.map(key => source[key]);
    return parts.every(value => value !== undefined && value !== null && value !== "")
      ? resource + ":" + parts.join("/")
      : resource + ":new:" + editorSession;
  }
  function pendingForCurrentEditor() {
    return [...pendingUploads.values()].filter(entry => entry.session === editorSession && entry.count > 0);
  }
  function uploadedForCurrentEditor() {
    return [...uploadedUnsaved.keys()].filter(key => key.startsWith(editorSession + "|"));
  }
  function syncCmsFlags() {
    window.__pvCmsSaving = cmsSaving;
    window.__pvCmsUploadPending = pendingForCurrentEditor().length > 0;
    window.__pvCmsRelatedDraft = Boolean(
      document.body.classList.contains("cms-editor-open") && draftsForCurrentParent().length);
  }
  function applyUploadSaveLock() {
    const saveButton = $("#cmsSaveRecord");
    if (!saveButton) return;
    const pending = pendingForCurrentEditor().length > 0;
    saveButton.disabled = cmsSaving || pending;
    saveButton.title = pending ? "Wait for the upload to finish before saving." : "";
    syncCmsFlags();
  }
  // R-09: lock every relevant editable control while a write is in flight.
  // The payload is always taken before this lock (serialize skips disabled
  // nodes), and each control's original disabled state is restored exactly.
  function applySaveLock() {
    if (!cmsSaving) return;
    $$("#cmsEditor button, #cmsEditor input, #cmsEditor select, #cmsEditor textarea, "
      + "#cmsRecords button, #cmsStage5Tools button, #cmsStage5Tools select, #cmsStage5Tools input, "
      + "#cmsResourceNav button, #cmsAddRecord, #cmsRefresh, #cmsSearch").forEach(node => {
      if (!lockedControls.has(node)) lockedControls.set(node, node.disabled);
      node.disabled = true;
    });
    $$("[data-works-dropzone], .cms-upload-field").forEach(node => {
      node.setAttribute("aria-disabled", "true");
      node.classList.add("is-locked");
    });
    syncCmsFlags();
  }
  function setCmsSaving(on) {
    if (on) {
      cmsSavingDepth += 1;
      cmsSaving = true;
      applySaveLock();
      return;
    }
    cmsSavingDepth = Math.max(0, cmsSavingDepth - 1);
    if (cmsSavingDepth > 0) return;
    cmsSaving = false;
    lockedControls.forEach((wasDisabled, node) => { node.disabled = wasDisabled; });
    lockedControls.clear();
    $$("[data-works-dropzone], .cms-upload-field").forEach(node => {
      node.removeAttribute("aria-disabled");
      node.classList.remove("is-locked");
    });
    applyUploadSaveLock();
    syncCmsFlags();
  }
  function blockedWhileSaving() {
    if (!cmsSaving) return false;
    setNotice("Wait for the current action to finish.", "error");
    return true;
  }
  function blockedWhileUploading() {
    if (!pendingForCurrentEditor().length) return false;
    setNotice("Wait for the upload to finish before saving. The uploaded file is not saved yet.", "error");
    return true;
  }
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
      subtitle: r => [r.slug, r.legacy_price_label || (r.starting_price != null && String(r.starting_price).trim() !== "" ? r.currency + " " + r.starting_price : "")].filter(Boolean).join(" · "),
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
  // Stage 5 progressive disclosure: important fields first, the rest grouped
  // under Advanced. Serialize order/payload shape are unchanged.
  const ADVANCED_BY_RESOURCE = {
    services: new Set(["client_requirements", "terms_markdown", "faq"]),
    producers: new Set(["equipment", "appearance"]),
    works: new Set(["metadata"])
  };
  function isAdvancedField(def, field) {
    if (ADVANCED_KEYS.has(field.key)) return true;
    if (ADVANCED_BY_RESOURCE[def.id]?.has(field.key)) return true;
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
      <label class="cms-works-url"><span>MP3 preview URL</span><input type="url" data-cms-field="audio_url" value="${escapeHtml(audioVal)}" placeholder="https://…"><small class="cms-field-hint cms-upload-status" role="status" aria-live="polite" data-upload-state="idle" data-upload-status="audio_url">MP3 only · max 15 MB</small></label>
      <label class="cms-works-url"><span>Cover image URL</span><input type="url" data-cms-field="cover_image_url" value="${escapeHtml(coverVal)}" placeholder="https://…"><small class="cms-field-hint cms-upload-status" role="status" aria-live="polite" data-upload-state="idle" data-upload-status="cover_image_url">JPG, PNG, WebP or AVIF · max 10 MB</small></label>
    </div>`;
    html += ["visibility", "is_featured"].map(key => render(byKey(key))).join("");
    html += `<details class="cms-advanced cms-legacy"><summary>Legacy — old video link (read-only)</summary><div class="cms-legacy-body">`
      + (String(videoVal).trim()
        ? `<label class="cms-field"><span>Legacy video link</span><input type="url" data-cms-field="video_url" value="${escapeHtml(videoVal)}" readonly></label><small class="cms-field-hint">Kept from before and saved as-is. It cannot be changed here; new works use an MP3 preview and cover.</small>`
        : `<p class="cms-legacy-empty">No old video link on this work. New works use an MP3 preview and cover.</p>`)
      + `</div></details>`;
    const advanced = def.fields.filter(field => isAdvancedField(def, field));
    html += `<details class="cms-advanced"><summary>Advanced — ID, slug, order &amp; metadata</summary>`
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
    return JSON.stringify($$("[data-cms-field], [data-oc-value]", host).map(node => [
      node.dataset.cmsField, node.type === "checkbox" ? node.checked : node.value
    ]));
  }
  function setDirty(dirty, force = false) {
    const changed = dirty !== editorDirty;
    editorDirty = dirty;
    window.__pvCmsDirty = dirty;
    $("#cmsEditor")?.classList.toggle("is-dirty", dirty);
    const unsaved = $("#cmsUnsaved");
    if (unsaved) {
      unsaved.hidden = !dirty;
      const label = pendingForCurrentEditor().length ? "Uploading…"
        : uploadedForCurrentEditor().length ? "Uploaded — not saved"
        : draftsForCurrentParent().length ? "Unsaved related draft" : "Unsaved changes";
      const textNode = [...unsaved.childNodes].find(node => node.nodeType === 3);
      if (textNode) textNode.textContent = label;
      else unsaved.appendChild(document.createTextNode(label));
    }
    syncCmsFlags();
    if (changed || force) window.dispatchEvent(new CustomEvent("admin-cms-dirty", { detail: { dirty } }));
  }
  function refreshDirty() {
    const mainDirty = editorBaseline !== null && editorFingerprint() !== editorBaseline;
    relatedDirty = draftsForCurrentParent().length > 0;
    setDirty(mainDirty || relatedDirty
      || pendingForCurrentEditor().length > 0 || uploadedForCurrentEditor().length > 0);
  }
  function resetDirtyBaseline() {
    editorBaseline = editorFingerprint();
    refreshDirty();
    window.dispatchEvent(new CustomEvent("admin-cms-dirty", { detail: { dirty: editorDirty } }));
  }
  // R-08/R-10 leave guard: a related draft is never auto-discarded (inline
  // banner: save / discard / back to editing); an in-flight upload warns
  // that its result will not be applied to another record.
  function confirmLeaveIfDirty() {
    captureRelatedDrafts();
    if (draftsForCurrentParent().length) {
      showRelatedGuard("Unsaved related draft — save it, discard it, or go back to editing before leaving this record.");
      return false;
    }
    if (pendingForCurrentEditor().length) {
      return window.confirm("An upload is still in progress for this record. Leave now? "
        + "The upload result will not be applied to another record. Stay to wait for it, then save.");
    }
    if (!editorDirty) return true;
    return window.confirm("You have unsaved changes in this record. Leave without saving?");
  }

  async function api(resource, method = "GET", body = null, keys = {}) {
    const params = { resource, ...keys };
    /* R-18: a received HTTP error is a definite rejection (the write was
       not applied); a rejected fetch (network drop/timeout) means the
       outcome is UNKNOWN — the server may have applied it. Callers that
       sequence writes (publish) must tell the two apart and verify via
       GET before any retry/recovery. `status`/`definite` carry that. */
    const response = await fetch("/api/admin-cms?" + encodeParams(params), {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    /* M-2 (round 2): the CMS API contract is JSON {ok:true, data:…} on
       success and {ok:false, message} on rejection (same shape every
       caller/mock already uses, incl. created.data). An HTTP 200 whose
       body is not that JSON — proxy/CDN HTML error page, truncated body,
       ok missing/not true — is NEVER success: for a write the outcome is
       unknown (no `definite`, so publish verifies via GET instead of
       assuming it applied), and for a GET it is a load failure, so a
       Retry refresh can never "verify" state from a non-JSON body.
       A received HTTP error, or an explicit {ok:false} body, stays a
       definite rejection exactly as before. */
    let result = null;
    let parsed = true;
    try { result = await response.json(); } catch { parsed = false; }
    const isObject = parsed && result !== null && typeof result === "object" && !Array.isArray(result);
    if (!response.ok || (isObject && result.ok === false)) {
      const error = new Error((isObject && result.message) || "The CMS request failed.");
      error.status = response.status;
      error.definite = true;
      throw error;
    }
    if (!isObject || result.ok !== true) {
      const error = new Error("The CMS returned an unexpected response, so the result could not be confirmed.");
      error.status = response.status;
      error.malformed = true;
      throw error;
    }
    return result;
  }
  const isSessionExpired = error => Boolean(error && error.status === 401);
  const isDefiniteFailure = error => Boolean(error && error.definite);

  function setEditorError(message, retryRefresh = false) {
    const node = $("#cmsEditorError");
    if (!node) return;
    node.hidden = !message;
    node.innerHTML = message
      ? escapeHtml(message) + (retryRefresh ? ' <button type="button" class="btn alt" data-cms-retry-refresh>Retry refresh</button>' : "")
      : "";
  }

  function setNotice(message, tone = "info") {
    const node = $("#cmsNotice");
    if (!node) return;
    node.textContent = message || "";
    node.dataset.tone = tone;
    node.classList.toggle("is-visible", Boolean(message));
  }

  // R-09: after a successful write whose refresh (GET) failed, the list
  // on screen may be stale. Say so in place and offer a GET-only retry;
  // the write itself is never repeated from here.
  function staleBannerHtml() {
    return '<div class="cms-stale-banner" id="cmsStaleBanner" role="alert">'
      + "<strong>Saved — this list may be stale.</strong> "
      + "<span>The latest data could not be loaded"
      + (lastLoadError ? " (" + escapeHtml(lastLoadError) + ")" : "")
      + ". Retry refresh only — do not save again.</span>"
      + '<button class="btn alt" type="button" data-cms-retry>Retry refresh</button></div>';
  }
  function renderStaleBanner() {
    $("#cmsStaleBanner")?.remove();
    if (!staleAfterWrite) return;
    const list = $("#cmsRecords");
    if (list) list.insertAdjacentHTML("afterbegin", staleBannerHtml());
  }

  // R-18: publish uncertainty. When a publish sequence cannot prove who
  // is live (recovery failed, verification GET failed, session expired
  // mid-sequence), this warning stays in the panel across ordinary
  // re-renders, publishing is blocked, and the only way out is a
  // GET-only Retry refresh that verifies the actual state. No version is
  // claimed live before that verification. Atomic publishing would need
  // a backend transaction and is a separate project — not done here.
  let publishUncertain = null; // { resource, recordKey, currentKey, scopeLabel, message, generation }
  let publishWarning = null; // verified-but-needs-attention banner (dismissible)
  let publishInFlight = false;
  /* M-4 (round 2): every new uncertain state gets a fresh generation.
     A Retry refresh may only clear/update the exact generation it
     started for — a slow GET that began before a newer uncertain state
     existed must never clear that newer block or claim verified state
     from stale data. retryInFlight additionally makes Retry single-
     flight (double-click = one GET), and the button renders disabled
     while it runs. */
  let publishUncertainGeneration = 0;
  let retryInFlight = false;
  function syncPublishFlags() {
    window.__pvPublishUncertain = Boolean(publishUncertain);
    window.__pvPublishInFlight = publishInFlight;
  }
  function renderPublishBanner() {
    syncPublishFlags();
    let banner = $("#cmsPublishWarning");
    const state = publishUncertain
      ? { tone: "uncertain", title: "Publish state uncertain — do not publish again yet.",
          message: publishUncertain.message, retry: true, dismiss: false }
      : publishWarning
      ? { tone: "verified", title: publishWarning.title,
          message: publishWarning.message, retry: false, dismiss: true }
      : null;
    if (!state) { banner?.remove(); return; }
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "cmsPublishWarning";
      banner.className = "cms-publish-warning";
      banner.setAttribute("role", "alert");
      const notice = $("#cmsNotice");
      if (notice) notice.after(banner);
      else $("#cmsPanel")?.prepend(banner);
    }
    banner.dataset.tone = state.tone;
    banner.innerHTML = "<strong>" + escapeHtml(state.title) + "</strong>"
      + "<p>" + escapeHtml(state.message) + "</p>"
      + '<div class="cms-publish-warning-actions">'
      + (state.retry ? '<button class="btn" type="button" data-cms-publish-retry'
        + (retryInFlight ? " disabled" : "") + ">Retry refresh (read-only)</button>" : "")
      + (state.dismiss ? '<button class="btn alt" type="button" data-cms-publish-dismiss>Dismiss</button>' : "")
      + "</div>";
  }
  function setPublishUncertain(info) {
    publishUncertainGeneration += 1;
    publishUncertain = { ...info, generation: publishUncertainGeneration };
    publishWarning = null;
    renderPublishBanner();
  }
  function setPublishWarning(title, message) {
    publishWarning = { title, message };
    renderPublishBanner();
  }
  function versionLabel(resource, record) {
    if (!record) return "none";
    if (resource === "tos_versions") return (record.title || "Terms of Service") + " v" + record.version_number;
    const form = (state.data.commission_forms || []).find(row => row.form_id === record.form_id);
    return (form?.name || "Commission form") + " v" + record.version_number;
  }
  function publishScope(resource, record) {
    return resource === "tos_versions"
      ? row => (row.service_id || null) === (record.service_id || null)
      : row => row.form_id === record.form_id;
  }
  function publishScopeLabel(resource, record) {
    if (resource !== "tos_versions") return "this commission form";
    if (!record.service_id) return "global Terms";
    const service = (state.data.services || []).find(row => row.service_id === record.service_id);
    return "Terms for " + (service?.name || record.service_id);
  }
  function versionKey(resource, record) {
    return resource === "tos_versions" ? { tos_version_id: record.tos_version_id }
      : { form_version_id: record.form_version_id };
  }
  function versionKeyValue(resource, record) {
    return resource === "tos_versions" ? record.tos_version_id : record.form_version_id;
  }
  // Fresh GET (afterWrite semantics: never a pre-write in-flight GET),
  // then read the actual statuses from the reloaded data.
  async function verifyPublishState(resource, record, current) {
    const ok = await loadData({ quiet: true, keepList: true, afterWrite: true });
    if (!ok) return { ok: false };
    /* M-2: a load that lacks this resource's list proves nothing about
       who is live — treat it as unverified, not as "no live version". */
    if (!Array.isArray(state.data[resource])) return { ok: false };
    const rows = state.data[resource];
    const key = resource === "tos_versions" ? "tos_version_id" : "form_version_id";
    const scope = publishScope(resource, record);
    return {
      ok: true,
      draft: rows.find(row => String(row[key]) === String(record[key])) || null,
      current: current ? rows.find(row => String(row[key]) === String(current[key])) || null : null,
      live: rows.filter(row => row.status === "published" && scope(row))
    };
  }
  // GET-only way out of the uncertain state. Clears the block only when
  // the refresh succeeds and the live state is therefore known.
  async function retryPublishRefresh() {
    if (retryInFlight) return; // M-4: double-click/programmatic re-entry = one GET
    if (cmsSaving || publishInFlight) { blockedWhileSaving(); return; }
    if (!publishUncertain) return;
    const info = publishUncertain;
    const generation = info.generation;
    const resource = info.resource;
    const rowsBefore = state.data[resource] || [];
    const key = resource === "tos_versions" ? "tos_version_id" : "form_version_id";
    const record = rowsBefore.find(row => String(row[key]) === String(info.recordKey))
      || { [key]: info.recordKey, service_id: info.serviceId ?? null, form_id: info.formId };
    const current = info.currentKey
      ? rowsBefore.find(row => String(row[key]) === String(info.currentKey)) || null : null;
    retryInFlight = true;
    renderPublishBanner(); // Retry button disabled while the GET runs
    try {
      const verified = await verifyPublishState(resource, record, current);
      /* M-4: if a newer uncertain state replaced the one this GET was
         started for, this result is stale for that block — leave the
         newer banner/block exactly as it is, claim nothing. */
      if (!publishUncertain || publishUncertain.generation !== generation) return;
      if (!verified.ok) {
        const base = info.message.split(" Retry refresh still could not load")[0];
        publishUncertain = { ...info, message: base
          + " Retry refresh still could not load the latest data"
          + (lastLoadError ? " (" + lastLoadError + ")" : "")
          + " — sign in again if your session expired, then retry. Publishing stays blocked." };
        setNotice("Still could not verify which version is live. Publishing stays blocked — Retry refresh only.", "error");
        return;
      }
      publishUncertain = null;
      const liveText = verified.live.length
        ? verified.live.map(row => versionLabel(resource, row)).join(", ") + " is live now (verified)."
        : "No version is live for " + info.scopeLabel + " right now (verified). "
          + "Publish the intended draft from the list when you are ready — nothing was published automatically.";
      setPublishWarning("Publish state verified.", liveText);
      setNotice("Records are up to date. " + liveText, "success");
    } finally {
      retryInFlight = false;
      renderPublishBanner(); // re-enable Retry / render verified banner
    }
  }
  window.__pvRetryPublishRefresh = retryPublishRefresh;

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
    captureRelatedDrafts(); // R-10: drafts survive in memory, never auto-discarded
    const editor = $("#cmsEditor");
    if (editor) editor.classList.add("hidden");
    document.body.classList.remove("cms-editor-open");
    setEditorError("");
    editorBaseline = null;
    relatedDirty = false;
    // R-08: closing invalidates this session's uploads and uploaded-but-
    // unsaved markers, so a late result can never land on another record.
    [...uploadedUnsaved.keys()].filter(key => key.startsWith(editorSession + "|"))
      .forEach(key => uploadedUnsaved.delete(key));
    editorSession += 1;
    setDirty(false, true);
    state.editing = null;
    state.editorTarget = null;
    const related = $("#cmsRelated");
    if (related) related.innerHTML = "";
    returnEditorToHost();
    placeEditorUnderTarget();
    syncCmsFlags();
  }

  function startLoad(options, epoch) {
    state.loading = true;
    loadEpoch = epoch;
    returnEditorToHost();
    if (!options.keepList) {
      $("#cmsRecords").innerHTML = '<div class="cms-empty" role="status">Loading records…</div>';
    }
    loadPromise = (async () => {
      try {
        const result = await api("all");
        /* M-2: GET all must carry a data object with resource lists.
           Missing/empty/wrong-shaped data is a load failure (caught
           below, previous state.data kept) — never an empty-but-"fresh"
           dataset that publish verification could read as "no version
           is live (verified)". */
        const data = result.data;
        if (!data || typeof data !== "object" || Array.isArray(data)
          || !definitions.some(def => Array.isArray(data[def.id]))) {
          throw new Error("The latest CMS data could not be verified (unexpected response).");
        }
        state.data = data;
        state.loaded = true;
        // F-1: a GET that started before a write must not clear the stale
        // flag or claim the list is up to date; the queued post-write GET
        // (or the stale banner) decides that.
        if (epoch === writeEpoch) staleAfterWrite = false;
        lastLoadError = "";
        window.__pvCmsData = state.data;
        document.dispatchEvent(new Event("admin-cms-loaded"));
        renderRecords();
        if (options.preserveRelatedEditor && document.body.classList.contains("cms-editor-open")) {
          renderRelated(); // R-10: restore related drafts after a refresh
          refreshDirty();
        }
        if (!options.quiet && epoch === writeEpoch) setNotice("Records are up to date.", "success");
        return true;
      } catch (error) {
        lastLoadError = error.message;
        if (!options.keepList && !staleAfterWrite) {
          $("#cmsRecords").innerHTML = '<div class="cms-empty cms-empty-error" role="alert"><strong>Could not load these records.</strong><p>'
            + escapeHtml(error.message) + '</p><button class="btn" type="button" data-cms-retry>Retry refresh</button></div>';
        } else {
          renderStaleBanner();
        }
        if (!options.quiet) setNotice(error.message, "error");
        return false;
      } finally {
        state.loading = false;
        loadPromise = null;
        if (cmsSaving) applySaveLock();
      }
    })();
    return loadPromise;
  }

  function loadData(options = {}) {
    // F-1: a post-write refresh must be a GET that starts after the write.
    // Sharing an in-flight GET that began before the write would present
    // pre-write data as fresh (false-fresh, no stale banner), so queue a
    // new GET behind it instead. Concurrent post-write callers share the
    // queued GET, which starts after all of their writes.
    if (options.afterWrite) {
      writeEpoch += 1;
      staleAfterWrite = true;
    }
    const needsFresh = options.afterWrite || staleAfterWrite;
    if (queuedLoad) {
      queuedLoadOptions = {
        ...queuedLoadOptions,
        keepList: queuedLoadOptions.keepList || options.keepList,
        preserveRelatedEditor: queuedLoadOptions.preserveRelatedEditor || options.preserveRelatedEditor,
        quiet: queuedLoadOptions.quiet && options.quiet
      };
      return queuedLoad;
    }
    if (loadPromise) {
      if (!needsFresh || loadEpoch === writeEpoch) return loadPromise;
      queuedLoadOptions = { ...options };
      queuedLoad = loadPromise.then(() => {
        const queuedOptions = queuedLoadOptions;
        queuedLoad = null;
        queuedLoadOptions = null;
        return startLoad(queuedOptions, writeEpoch);
      });
      return queuedLoad;
    }
    return startLoad(options, writeEpoch);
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
    // R-19: sections of a published OR archived Terms version are locked
    // (edit + archive disabled); an already-archived version cannot be
    // archived again. Archived versions stay openable for restore only.
    const lockedSection = state.resource === "tos_sections"
      && ["published", "archived"].includes(String(status).toLowerCase());
    const archivedVersion = ["tos_versions", "commission_form_versions"].includes(state.resource)
      && record.status === "archived";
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
        <button class="btn alt" type="button" data-cms-archive="${index}" ${lockedSection || archivedVersion ? "disabled" : ""}>${state.resource === "work_producers" ? "Remove link" : "Archive"}</button>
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
        return "No " + activeDefinition().label.toLowerCase() + " yet. Add the first one to get started."
          + addBtn("＋ Add " + activeDefinition().noun);
    }
  }

  // --- Stage 5 Portfolio / Services / Producers rendering ---
  const isContentResource = () => CONTENT_RESOURCES.includes(state.resource);
  const safeImg = url => /^(https:\/\/|data:image\/)/i.test(String(url || "").trim()) ? String(url).trim() : "";
  const safeHttps = url => /^https:\/\//i.test(String(url || "").trim()) ? String(url).trim() : "";
  function moneyUsd(amount, currency) {
    if (amount == null || amount === "") return "";
    const cur = String(currency || "USD").trim() || "USD";
    const num = Number(amount);
    if (!Number.isFinite(num)) return cur + " " + amount;
    const text = num.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return cur.toUpperCase() === "USD" ? "$" + text : cur + " " + text;
  }
  function servicePrice(record) {
    if (record.legacy_price_label) return String(record.legacy_price_label);
    if (record.starting_price == null || String(record.starting_price).trim() === "") return "Quote";
    const price = moneyUsd(record.starting_price, record.currency);
    if (!price) return "Quote";
    return record.pricing_model === "fixed" ? price : "from " + price;
  }
  function priceOrQuote(amount, currency) {
    return moneyUsd(amount, currency) || "Quote";
  }
  function categoryName(id) {
    return (state.data.categories || []).find(c => c.category_id === id)?.name || (id || "Uncategorized");
  }
  function workCredits(workId) {
    return (state.data.work_producers || []).filter(r => r.work_id === workId)
      .slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  }
  function creditsText(workId) {
    const credits = workCredits(workId);
    if (!credits.length) return "No credits yet";
    return credits.map(r => producerName(r.producer_id) + (r.credit_role && r.credit_role !== "Producer" ? " · " + r.credit_role : "")).join(", ");
  }
  function statusPill(status) {
    const key = String(status).toLowerCase().replace(/[^a-z]+/g, "-");
    return '<span class="cms-status" data-status="' + escapeHtml(key) + '">' + escapeHtml(status) + "</span>";
  }
  function recordActions(record, index, editLabel, archiveLabel = "Archive") {
    return '<div class="cms-record-actions s5-actions">'
      + '<button class="btn alt" type="button" data-cms-edit="' + index + '">' + escapeHtml(editLabel) + "</button>"
      + '<button class="btn alt s5-archive" type="button" data-cms-archive="' + index + '">' + escapeHtml(archiveLabel) + "</button></div>";
  }
  function coverHtml(url, title, cls) {
    const src = safeImg(url);
    return '<span class="s5-cover ' + cls + '">' + (src
      ? '<img src="' + escapeHtml(src) + '" alt="" loading="lazy" onerror="this.remove()">'
      : '<span class="s5-cover-empty" aria-hidden="true">♪</span><small>No cover yet</small>')
      + "</span>";
  }
  function workPreviewHtml(record) {
    const audio = safeHttps(record.audio_url);
    const video = safeHttps(record.video_url);
    let html = "";
    if (audio) html += '<audio class="s5-audio" controls preload="none" src="' + escapeHtml(audio) + '" aria-label="Audio preview for ' + escapeHtml(record.title || record.work_id) + '"></audio>';
    else if (String(record.audio_url || "").trim()) html += '<small class="s5-warn">Audio link is not HTTPS — preview unavailable.</small>';
    if (video && /\.(mp4|webm)(\?|#|$)/i.test(video)) {
      html += '<video class="s5-video" controls preload="metadata" src="' + escapeHtml(video) + '" aria-label="Legacy video preview"></video>';
    } else if (video) {
      html += '<a class="s5-legacy-link" href="' + escapeHtml(video) + '" target="_blank" rel="noopener noreferrer">Legacy video ↗</a>';
    }
    return html;
  }
  function workCardHtml(record, index) {
    const status = record.visibility === "published" ? "Published" : record.visibility === "archived" ? "Archived" : "Draft";
    const list = view.worksMode === "list";
    return '<div class="cms-record-wrap s5-wrap" data-cms-record-index="' + index + '">'
      + '<article class="cms-record s5-work' + (list ? " is-list" : " is-grid") + '">'
      + coverHtml(record.cover_image_url, record.title, list ? "is-thumb" : "is-card")
      + '<div class="cms-record-copy s5-copy">'
      + '<div class="cms-record-topline"><strong>' + escapeHtml(record.title || record.work_id) + "</strong>"
      + (record.is_featured ? '<span class="s5-featured">★ Featured</span>' : "") + statusPill(status) + recordChips(record) + "</div>"
      + '<p class="s5-meta">' + escapeHtml(creditsText(record.work_id)) + " · " + escapeHtml(categoryName(record.category_id)) + "</p>"
      + (record.description ? '<p class="s5-desc">' + escapeHtml(record.description) + "</p>" : "")
      + workPreviewHtml(record)
      + '<small class="s5-order">Order ' + escapeHtml(record.display_order ?? 0) + " · " + escapeHtml(record.slug || record.work_id) + "</small>"
      + "</div>" + recordActions(record, index, "Edit work") + "</article></div>";
  }
  function serviceRowHtml(record, index) {
    const status = record.status === "published" ? "Published" : record.status === "archived" ? "Archived" : "Draft";
    const packages = (state.data.service_packages || []).filter(r => r.service_id === record.service_id)
      .slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    const addons = (state.data.service_addons || []).filter(r => r.service_id === record.service_id)
      .slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    const meta = [record.estimated_delivery_days != null ? record.estimated_delivery_days + " days" : "",
      record.included_revisions != null ? record.included_revisions + (record.included_revisions === 1 ? " revision" : " revisions") : "",
      packages.length + (packages.length === 1 ? " package" : " packages"),
      addons.length + (addons.length === 1 ? " add-on" : " add-ons")].filter(Boolean).join(" · ");
    const related = [...packages.map(r => r.name + " " + priceOrQuote(r.price_amount, r.currency) + (r.is_active ? "" : " (inactive)")),
      ...addons.map(r => "+ " + r.name + " " + priceOrQuote(r.price_amount, r.currency) + (r.is_active ? "" : " (inactive)"))];
    const deliverables = Array.isArray(record.deliverables) ? record.deliverables.filter(Boolean) : [];
    return '<div class="cms-record-wrap s5-wrap" data-cms-record-index="' + index + '">'
      + '<article class="cms-record s5-service">'
      + coverHtml(record.thumbnail_url, record.name, "is-thumb")
      + '<div class="cms-record-copy s5-copy">'
      + '<div class="cms-record-topline"><strong>' + escapeHtml(record.name || record.service_id) + "</strong>" + statusPill(status) + "</div>"
      + (record.short_description ? '<p class="s5-desc">' + escapeHtml(record.short_description) + "</p>" : "")
      + (record.description ? '<p class="s5-desc s5-desc-full">' + escapeHtml(record.description) + "</p>" : "")
      + '<p class="s5-meta">' + escapeHtml(meta) + "</p>"
      + (deliverables.length ? '<p class="s5-deliverables">Deliverables: ' + escapeHtml(deliverables.slice(0, 4).join(" · ")) + (deliverables.length > 4 ? " · +" + (deliverables.length - 4) + " more" : "") + "</p>" : "")
      + (related.length ? '<p class="s5-related-line">' + escapeHtml(related.join(" · ")) + "</p>" : '<p class="s5-related-line">No packages or add-ons yet — add them inside Edit service.</p>')
      + '<small class="s5-order">Order ' + escapeHtml(record.display_order ?? 0) + " · " + escapeHtml(record.slug || record.service_id) + "</small>"
      + '</div><div class="s5-price">' + escapeHtml(servicePrice(record)) + "</div>"
      + recordActions(record, index, "Edit service") + "</article></div>";
  }
  function producerRowHtml(record, index) {
    const credits = (state.data.work_producers || []).filter(r => r.producer_id === record.producer_id);
    const workTitles = credits.map(r => (state.data.works || []).find(w => w.work_id === r.work_id)?.title || r.work_id);
    const tags = [...(Array.isArray(record.specializations) ? record.specializations : []),
      ...(Array.isArray(record.genres) ? record.genres : [])].filter(Boolean);
    const avatar = safeImg(record.avatar_url);
    return '<div class="cms-record-wrap s5-wrap" data-cms-record-index="' + index + '">'
      + '<article class="cms-record s5-producer">'
      + '<span class="s5-avatar">' + (avatar ? '<img src="' + escapeHtml(avatar) + '" alt="" loading="lazy" onerror="this.remove()">' : escapeHtml(String(record.display_name || record.producer_id || "?").slice(0, 1).toUpperCase())) + "</span>"
      + '<div class="cms-record-copy s5-copy">'
      + '<div class="cms-record-topline"><strong>' + escapeHtml(record.display_name || record.producer_id) + "</strong>"
      + statusPill(record.is_visible ? "Visible" : "Hidden")
      + '<span class="cms-chip">' + escapeHtml(String(record.commission_status || "not_listed").replace(/_/g, " ")) + "</span></div>"
      + '<p class="s5-meta">' + escapeHtml([record.alias, record.role_title].filter(Boolean).join(" · ") || record.producer_id) + "</p>"
      + (tags.length ? '<p class="s5-desc">' + escapeHtml(tags.join(" · ")) + "</p>" : "")
      + '<p class="s5-related-line">' + (workTitles.length
          ? "Credited on " + workTitles.length + (workTitles.length === 1 ? " work: " : " works: ") + escapeHtml(workTitles.join(", "))
          : "Not credited on any work yet — add credits inside Edit work.") + "</p>"
      + '<small class="s5-order">Order ' + escapeHtml(record.display_order ?? 0) + " · " + escapeHtml(record.producer_id) + "</small>"
      + "</div>" + recordActions(record, index, "Edit producer") + "</article></div>";
  }
  function categoryRowHtml(record, index) {
    const works = (state.data.works || []).filter(w => w.category_id === record.category_id);
    const published = works.filter(w => w.visibility === "published").length;
    return '<div class="cms-record-wrap s5-wrap" data-cms-record-index="' + index + '">'
      + '<article class="cms-record s5-simple"><div class="cms-record-copy s5-copy">'
      + '<div class="cms-record-topline"><strong>' + escapeHtml(record.name || record.category_id) + "</strong>"
      + statusPill(record.is_visible ? "Visible" : "Hidden") + recordChips(record) + "</div>"
      + (record.description ? '<p class="s5-desc">' + escapeHtml(record.description) + "</p>" : "")
      + '<p class="s5-meta">' + works.length + (works.length === 1 ? " work" : " works") + " · " + published + " published</p>"
      + '<small class="s5-order">Order ' + escapeHtml(record.display_order ?? 0) + " · " + escapeHtml(record.category_id) + "</small>"
      + "</div>" + recordActions(record, index, "Edit category") + "</article></div>";
  }
  function packageRowHtml(record, index) {
    const def = activeDefinition();
    const service = (state.data.services || []).find(s => s.service_id === record.service_id);
    const deliverables = Array.isArray(record.deliverables) ? record.deliverables.filter(Boolean) : [];
    const meta = [service?.name || record.service_id,
      record.estimated_delivery_days != null ? record.estimated_delivery_days + " days" : "",
      record.additional_delivery_days != null ? "+" + record.additional_delivery_days + " days" : "",
      record.included_revisions != null ? record.included_revisions + " revisions" : ""].filter(Boolean).join(" · ");
    return '<div class="cms-record-wrap s5-wrap" data-cms-record-index="' + index + '">'
      + '<article class="cms-record s5-simple"><div class="cms-record-copy s5-copy">'
      + '<div class="cms-record-topline"><strong>' + escapeHtml(record.name) + "</strong>"
      + statusPill(record.is_active ? "Active" : "Inactive") + "</div>"
      + (record.description ? '<p class="s5-desc">' + escapeHtml(record.description) + "</p>" : "")
      + '<p class="s5-meta">' + escapeHtml(meta) + "</p>"
      + (deliverables.length ? '<p class="s5-deliverables">Deliverables: ' + escapeHtml(deliverables.join(" · ")) + "</p>" : "")
      + '<small class="s5-order">Order ' + escapeHtml(record.display_order ?? 0) + "</small>"
      + '</div><div class="s5-price">' + escapeHtml(priceOrQuote(record.price_amount, record.currency)) + "</div>"
      + recordActions(record, index, "Edit " + def.noun) + "</article></div>";
  }
  function creditRowHtml(record, index) {
    const work = (state.data.works || []).find(w => w.work_id === record.work_id);
    return '<div class="cms-record-wrap s5-wrap" data-cms-record-index="' + index + '">'
      + '<article class="cms-record s5-simple"><div class="cms-record-copy s5-copy">'
      + '<div class="cms-record-topline"><strong>' + escapeHtml((work?.title || record.work_id) + " — " + producerName(record.producer_id)) + "</strong>"
      + statusPill("Linked") + "</div>"
      + '<p class="s5-meta">' + escapeHtml(record.credit_role || "Producer") + " · Order " + escapeHtml(record.display_order ?? 0) + "</p>"
      + "</div>" + recordActions(record, index, "Edit credit", "Remove link") + "</article></div>";
  }
  function stage5RecordHtml(record, def, index) {
    switch (state.resource) {
      case "works": return workCardHtml(record, index);
      case "services": return serviceRowHtml(record, index);
      case "producers": return producerRowHtml(record, index);
      case "categories": return categoryRowHtml(record, index);
      case "service_packages": case "service_addons": return packageRowHtml(record, index);
      case "work_producers": return creditRowHtml(record, index);
      default: return recordSummary(record, def, index);
    }
  }
  function statusFilterOptions() {
    switch (state.resource) {
      case "works": case "services":
        return [["all", "All statuses"], ["published", "Published"], ["draft", "Draft"], ["archived", "Archived"]];
      case "producers": case "categories":
        return [["all", "All visibility"], ["visible", "Visible"], ["hidden", "Hidden"]];
      case "service_packages": case "service_addons":
        return [["all", "All"], ["active", "Active"], ["inactive", "Inactive"]];
      default: return null;
    }
  }
  function matchesStatus(record) {
    if (view.status === "all") return true;
    if (state.resource === "works") return (record.visibility || "draft") === view.status;
    if (state.resource === "services") return (record.status || "draft") === view.status;
    if (state.resource === "producers" || state.resource === "categories") {
      return view.status === "visible" ? Boolean(record.is_visible) : !record.is_visible;
    }
    if (state.resource === "service_packages" || state.resource === "service_addons") {
      return view.status === "active" ? Boolean(record.is_active) : !record.is_active;
    }
    return true;
  }
  function sortRecords(items) {
    const title = r => String(activeDefinition().title(r) || "").toLowerCase();
    const order = r => Number(r.display_order ?? 0) || 0;
    // No conversion exists, so raw amounts must not be compared across
    // currencies: USD first (by amount), then other currencies grouped
    // A-Z (by amount inside each), legacy-label / no-price last.
    const priceKey = r => {
      const v = state.resource === "services" ? r.starting_price : r.price_amount;
      const legacy = state.resource === "services" && Boolean(r.legacy_price_label);
      if (legacy || v == null || String(v).trim() === "" || !Number.isFinite(Number(v))) {
        return [2, "", 0];
      }
      const cur = String(r.currency || "USD").trim().toUpperCase() || "USD";
      return [cur === "USD" ? 0 : 1, cur, Number(v)];
    };
    const byPrice = dir => (a, b) => {
      const ka = priceKey(a.record), kb = priceKey(b.record);
      return ka[0] - kb[0] || ka[1].localeCompare(kb[1]) || dir * (ka[2] - kb[2])
        || title(a.record).localeCompare(title(b.record));
    };
    const by = {
      order: (a, b) => order(a.record) - order(b.record) || title(a.record).localeCompare(title(b.record)),
      title: (a, b) => title(a.record).localeCompare(title(b.record)),
      "title-desc": (a, b) => title(b.record).localeCompare(title(a.record)),
      status: (a, b) => String(activeDefinition().status(a.record)).localeCompare(String(activeDefinition().status(b.record))) || order(a.record) - order(b.record),
      featured: (a, b) => Number(Boolean(b.record.is_featured)) - Number(Boolean(a.record.is_featured)) || order(a.record) - order(b.record),
      "price-asc": byPrice(1),
      "price-desc": byPrice(-1)
    }[view.sort] || (() => 0);
    return items.slice().sort(by);
  }
  function renderStage5Tools() {
    const host = $("#cmsStage5Tools");
    if (!host) return;
    if (!isContentResource()) { host.innerHTML = ""; host.hidden = true; return; }
    host.hidden = false;
    const tabs = (SECTION_TABS[state.resource] || []).map(([resource, label]) =>
      '<button type="button" class="s5-tab' + (resource === state.resource ? " is-active" : "")
      + '" data-s5-section="' + resource + '" aria-pressed="' + String(resource === state.resource) + '">'
      + escapeHtml(label) + ' <span>' + (state.data[resource] || []).length + "</span></button>").join("");
    const statusOptions = statusFilterOptions();
    const statusSelect = statusOptions
      ? '<label class="s5-filter"><span>Status</span><select data-s5-status aria-label="Filter by status">'
        + statusOptions.map(([v, l]) => '<option value="' + v + '"' + (view.status === v ? " selected" : "") + ">" + l + "</option>").join("")
        + "</select></label>" : "";
    let extra = "";
    if (state.resource === "works") {
      const cats = (state.data.categories || []).slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
      const producers = (state.data.producers || []).slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
      extra = '<label class="s5-filter"><span>Category</span><select data-s5-category aria-label="Filter by category">'
        + '<option value="all"' + (view.category === "all" ? " selected" : "") + ">All categories</option>"
        + cats.map(c => '<option value="' + escapeHtml(c.category_id) + '"' + (view.category === c.category_id ? " selected" : "") + ">" + escapeHtml(c.name || c.category_id) + "</option>").join("")
        + '<option value="__none"' + (view.category === "__none" ? " selected" : "") + ">Uncategorized</option></select></label>"
        + '<label class="s5-filter"><span>Producer</span><select data-s5-producer aria-label="Filter by producer">'
        + '<option value="all"' + (view.producer === "all" ? " selected" : "") + ">All producers</option>"
        + '<option value=":uncredited:"' + (view.producer === ":uncredited:" ? " selected" : "") + ">Missing credits</option>"
        + producers.map(p => '<option value="' + escapeHtml(p.producer_id) + '"' + (view.producer === p.producer_id ? " selected" : "") + ">" + escapeHtml(p.display_name || p.producer_id) + "</option>").join("")
        + "</select></label>"
        + '<label class="s5-check"><input type="checkbox" data-s5-featured' + (view.featuredOnly ? " checked" : "") + "> Featured only</label>";
    }
    const sortOptions = [["order", "Manual order"], ["title", "Title A–Z"], ["title-desc", "Title Z–A"], ["status", "Status"]];
    if (state.resource === "works") sortOptions.push(["featured", "Featured first"]);
    if (["services", "service_packages", "service_addons"].includes(state.resource)) {
      sortOptions.push(["price-asc", "Price: low to high (USD first)"], ["price-desc", "Price: high to low (USD first)"]);
    }
    const sortSelect = '<label class="s5-filter"><span>Sort</span><select data-s5-sort aria-label="Sort records">'
      + sortOptions.map(([v, l]) => '<option value="' + v + '"' + (view.sort === v ? " selected" : "") + ">" + l + "</option>").join("")
      + "</select></label>";
    const viewToggle = state.resource === "works"
      ? '<div class="s5-viewtoggle" role="group" aria-label="Works view">'
        + '<button type="button" data-s5-view="grid" aria-pressed="' + String(view.worksMode === "grid") + '" class="' + (view.worksMode === "grid" ? "is-active" : "") + '">▦ Grid</button>'
        + '<button type="button" data-s5-view="list" aria-pressed="' + String(view.worksMode === "list") + '" class="' + (view.worksMode === "list" ? "is-active" : "") + '">☰ List</button></div>'
      : "";
    host.innerHTML = '<div class="s5-tabs" role="group" aria-label="Section">' + tabs + "</div>"
      + '<div class="s5-filterrow">' + statusSelect + extra + sortSelect + viewToggle + "</div>";
  }
  function resetStage5Filters() {
    view.status = "all"; view.category = "all"; view.producer = "all"; view.featuredOnly = false;
  }
  // R5-02: Overview health / Ctrl K / pool jumps (gotoCms) must land on the
  // target record even when a Stage 5 filter on the already-active resource
  // hides it, so a jump always resets filters/search state first.
  window.__pvCmsResetFiltersForJump = () => {
    resetStage5Filters();
    const box = $("#cmsSearch");
    if (box) box.value = "";
    if (state.loaded) renderRecords();
  };

  function renderRecords() {
    const def = activeDefinition();
    const search = ($("#cmsSearch")?.value || "").trim().toLowerCase();
    const records = activeRecords();
    let visible = records.map((record, index) => ({ record, index })).filter(({ record }) => {
      if (search && !JSON.stringify(record).toLowerCase().includes(search)) return false;
      if (!isContentResource()) return true;
      if (!matchesStatus(record)) return false;
      if (state.resource === "works") {
        if (view.featuredOnly && !record.is_featured) return false;
        if (view.category === "__none" && record.category_id) return false;
        if (view.category !== "all" && view.category !== "__none" && record.category_id !== view.category) return false;
        if (view.producer === ":uncredited:") {
          if (!Array.isArray(state.data.work_producers) || workCredits(record.work_id).length) return false;
        } else if (view.producer !== "all" && !workCredits(record.work_id).some(r => r.producer_id === view.producer)) return false;
      }
      return true;
    });
    if (isContentResource()) visible = sortRecords(visible);
    returnEditorToHost();
    poolWorkIdSet = new Set(typeof window.pvComputePool === "function"
      ? window.pvComputePool(state.data.works || [], state.data.categories || [],
          window.__pvFreebiesSaved || []).poolWorkIds
      : []);
    renderResources();
    const panel = $("#cmsPanel");
    if (panel) panel.dataset.cmsResource = state.resource;
    const copy = SECTION_COPY[state.resource];
    if (copy && panel?.dataset.cmsMode !== "legal") {
      $("#cmsTitle").textContent = copy[0];
      $("#cmsIntro").textContent = copy[1];
      $("#cmsEyebrow").textContent = "Content";
      $("#cmsPhaseLabel").textContent = "PORTFOLIO & SERVICES";
    }
    renderStage5Tools();
    $("#cmsCollectionTitle").textContent = def.label;
    const filtered = Boolean(search) || (isContentResource() && (view.status !== "all" || view.category !== "all" || view.producer !== "all" || view.featuredOnly));
    $("#cmsCollectionMeta").textContent = filtered
      ? "Showing " + visible.length + " of " + records.length + " records"
      : records.length + (records.length === 1 ? " record" : " records");
    const list = $("#cmsRecords");
    list.classList.toggle("s5-grid", state.resource === "works" && view.worksMode === "grid");
    list.classList.toggle("s5-list", !(state.resource === "works" && view.worksMode === "grid"));
    list.innerHTML = visible.length
      ? visible.map(({ record, index }) => stage5RecordHtml(record, def, index)).join("")
      : '<div class="cms-empty">' + (filtered
          ? "No records match this search or filter."
            + '<div class="cms-empty-action"><button class="btn alt" type="button" data-s5-clear>Clear search &amp; filters</button></div>'
          : emptyStateHtml()) + "</div>";
    $("#cmsAddRecord").textContent = "＋ Add " + def.noun;
    renderStaleBanner();
    placeEditorUnderTarget();
    if (cmsSaving) applySaveLock();
    syncCmsFlags();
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
        <small class="cms-field-hint cms-upload-status" role="status" aria-live="polite" data-upload-state="idle" data-upload-status="${field.key}">JPG, PNG, WebP or AVIF · max 10 MB</small>${hint}</div>`;
    }
    if (field.type === "audio") {
      return `<div class="cms-field cms-upload-field${wide}"><label for="${id}">${escapeHtml(field.label)}</label>
        <input id="${id}" type="url" data-cms-field="${field.key}" value="${escapeHtml(val)}" placeholder="https://…">
        <label class="cms-upload-trigger">Upload MP3 preview <input type="file" accept=".mp3,audio/mpeg" data-cms-upload="${field.key}" data-upload-kind="audio"></label>
        <small class="cms-field-hint cms-upload-status" role="status" aria-live="polite" data-upload-state="idle" data-upload-status="${field.key}">MP3 only · max 15 MB</small>${hint}</div>`;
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
        rows = Object.entries(parsed).map(([key, value]) => ({ key: String(key), value: value == null ? "" : String(value), original: value }));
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
          ? Object.entries(parsed).map(([key, value]) => ({ key: String(key), value: value == null ? "" : String(value), original: value }))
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
        if (key) obj[key] = fieldKey === "appearance" && Object.hasOwn(row, "original") &&
          row.value === String(row.original ?? "") ? row.original : String(row.value ?? "");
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


  // --- R-10: related drafts (Package / Add-on / Producer Credit) ---
  // A draft lives in memory keyed by parent + related record. It is
  // captured on every edit and restored after re-renders, refreshes,
  // switching related forms or editing another credit. It is only ever
  // saved or discarded by an explicit button — never auto-saved,
  // auto-discarded or published.
  function currentParent() {
    if (!state.editing) return null;
    if (state.resource === "works") return { resource: "works", key: state.editing.work_id };
    if (state.resource === "services") return { resource: "services", key: state.editing.service_id };
    return null;
  }
  function draftsForParent(parentResource, parentKey) {
    return [...relatedDrafts.values()].filter(draft =>
      draft.parentResource === parentResource && String(draft.parentKey) === String(parentKey));
  }
  function draftsForCurrentParent() {
    const parent = currentParent();
    return parent ? draftsForParent(parent.resource, parent.key) : [];
  }
  function formDraftKey(parent, resource, keyValue) {
    return parent.resource + ":" + parent.key + "|" + resource + "|" + (keyValue === null ? "new" : keyValue);
  }
  function creditDraftKey(parent, producerId) {
    return parent.resource + ":" + parent.key + "|credit|" + producerId;
  }
  function baselineFieldValue(field, record) {
    const val = record?.[field.key] === undefined
      ? (field.default ?? (field.type === "json" ? "{}" : "")) : record[field.key];
    if (field.type === "boolean") return val === true;
    if (field.type === "json") return typeof val === "string" ? val : JSON.stringify(val, null, 2);
    if (field.type === "tags") return Array.isArray(val) ? val.join("\n") : String(val ?? "");
    if (field.type === "date") return String(val || "").slice(0, 10);
    return String(val ?? "");
  }
  function formBaseline(resource, keyValue) {
    const def = byId(resource);
    const parent = currentParent();
    const record = keyValue === null
      ? { service_id: parent?.key }
      : (state.data[resource] || []).find(row => String(row[def.keys[0]]) === String(keyValue));
    const values = {};
    def.fields.forEach(field => { values[field.key] = baselineFieldValue(field, record); });
    return values;
  }
  function captureRelatedDrafts(except = new Set()) {
    const parent = currentParent();
    const host = $("#cmsRelated");
    if (!parent || !host) return;
    const form = $("[data-related-form]", host);
    // Only capture when the DOM form is the form relatedForm points at;
    // during a switch the old form is still in the DOM and must not be
    // misread as a draft of the newly opened related record.
    if (form && relatedForm && form.dataset.relatedForm === relatedForm.resource
      && form.dataset.relatedFormKey === String(relatedForm.keyValue ?? "new")) {
      const key = formDraftKey(parent, relatedForm.resource, relatedForm.keyValue);
      if (!except.has(key)) {
        const values = {};
        $$("[data-cms-field]", form).forEach(node => {
          values[node.dataset.cmsField] = node.type === "checkbox" ? node.checked : node.value;
        });
        const baseline = formBaseline(relatedForm.resource, relatedForm.keyValue);
        if (JSON.stringify(values) === JSON.stringify(baseline)) relatedDrafts.delete(key);
        else {
          const def = byId(relatedForm.resource);
          const record = relatedForm.keyValue === null ? null
            : (state.data[relatedForm.resource] || [])
              .find(row => String(row[def.keys[0]]) === String(relatedForm.keyValue));
          relatedDrafts.set(key, {
            key, kind: "form", parentResource: parent.resource, parentKey: parent.key,
            resource: relatedForm.resource, keyValue: relatedForm.keyValue, values,
            label: (relatedForm.keyValue === null ? "New " : "") + def.noun
              + (values.name ? " “" + values.name + "”" : record ? " “" + def.title(record) + "”" : "")
          });
        }
      }
    }
    $$("[data-credit]", host).forEach(row => {
      const key = creditDraftKey(parent, row.dataset.credit);
      if (except.has(key)) return;
      const values = {
        credit_role: $("[data-credit-role]", row)?.value ?? "",
        display_order: $("[data-credit-order]", row)?.value ?? ""
      };
      const baseline = {
        credit_role: row.dataset.creditBaselineRole ?? "Producer",
        display_order: row.dataset.creditBaselineOrder ?? "0"
      };
      if (JSON.stringify(values) === JSON.stringify(baseline)) relatedDrafts.delete(key);
      else relatedDrafts.set(key, {
        key, kind: "credit", parentResource: parent.resource, parentKey: parent.key,
        resource: "work_producers", keyValue: row.dataset.credit, values,
        label: "credit for " + producerName(row.dataset.credit)
      });
    });
    const newProducer = $("[data-credit-new-producer]", host);
    if (newProducer) {
      const key = creditDraftKey(parent, "new");
      if (!except.has(key)) {
        const values = {
          producer_id: newProducer.value,
          credit_role: $("[data-credit-new-role]", host)?.value ?? "",
          display_order: $("[data-credit-new-order]", host)?.value ?? ""
        };
        const baseline = {
          producer_id: newProducer.dataset.creditBaselineProducer ?? "",
          credit_role: "Producer",
          display_order: newProducer.dataset.creditBaselineOrder ?? ""
        };
        if (JSON.stringify(values) === JSON.stringify(baseline)) relatedDrafts.delete(key);
        else relatedDrafts.set(key, {
          key, kind: "credit-new", parentResource: parent.resource, parentKey: parent.key,
          resource: "work_producers", keyValue: null, values, label: "new credit"
        });
      }
    }
    relatedDirty = draftsForCurrentParent().length > 0;
    syncRelatedDraftBanner();
    syncCmsFlags();
  }
  function syncRelatedDraftBanner() {
    const host = $("#cmsRelated");
    if (!host || !document.body.classList.contains("cms-editor-open")) return;
    const existing = $("[data-related-draft-banner]", host);
    const html = relatedDraftBannerHtml();
    if (!html) { existing?.remove(); return; }
    if (!existing) host.insertAdjacentHTML("afterbegin", html);
    else if (existing.dataset.drafts !== draftsForCurrentParent().map(d => d.label).join(", ")) {
      existing.outerHTML = html;
    }
    if (cmsSaving) applySaveLock();
  }
  function relatedDraftBannerHtml() {
    const drafts = draftsForCurrentParent();
    if (!drafts.length) return "";
    return '<div class="cms-related-draft-banner" role="alert" data-related-draft-banner data-drafts="'
      + escapeHtml(drafts.map(d => d.label).join(", ")) + '">'
      + "<strong>Unsaved related draft: " + escapeHtml(drafts.map(d => d.label).join(", ")) + ".</strong> "
      + "<span>Not saved yet — it will not be auto-saved or published. Save it, discard it, or keep editing.</span>"
      + '<span class="cms-related-draft-actions">'
      + '<button class="btn" type="button" data-related-draft-save>Save related draft</button>'
      + '<button class="btn alt" type="button" data-related-draft-discard>Discard draft</button>'
      + '<button class="btn alt" type="button" data-related-draft-back>Back to editing</button>'
      + "</span></div>";
  }
  function showRelatedGuard(message) {
    setNotice(message, "error");
    const banner = $("[data-related-draft-banner]");
    if (banner) {
      banner.scrollIntoView({ block: "nearest" });
      $("[data-related-draft-back]", banner)?.focus({ preventScroll: true });
    }
    syncCmsFlags();
  }
  function applyRelatedDraftsToDom() {
    const parent = currentParent();
    const host = $("#cmsRelated");
    if (!parent || !host) return;
    draftsForCurrentParent().forEach(draft => {
      if (draft.kind === "credit") {
        const row = $$("[data-credit]", host).find(node => node.dataset.credit === String(draft.keyValue));
        if (!row) return;
        const role = $("[data-credit-role]", row);
        const order = $("[data-credit-order]", row);
        if (role) role.value = draft.values.credit_role;
        if (order) order.value = draft.values.display_order;
      } else if (draft.kind === "credit-new") {
        const producer = $("[data-credit-new-producer]", host);
        if (producer && [...producer.options].some(option => option.value === draft.values.producer_id)) {
          producer.value = draft.values.producer_id;
        }
        const role = $("[data-credit-new-role]", host);
        const order = $("[data-credit-new-order]", host);
        if (role) role.value = draft.values.credit_role;
        if (order) order.value = draft.values.display_order;
      }
      // Form drafts render from their values in relatedFormHtml.
    });
  }
  function serializeDraftValues(def, values, editing) {
    const payload = {};
    for (const field of def.fields) {
      if (!(field.key in values)) continue;
      const raw = values[field.key];
      if (field.type === "boolean") payload[field.key] = raw === true;
      else if (field.type === "number") {
        payload[field.key] = String(raw).trim() === "" ? null
          : (field.integer ? Number.parseInt(raw, 10) : Number(raw));
      } else if (field.type === "json") {
        try { payload[field.key] = JSON.parse(raw || (field.default || "{}")); }
        catch { throw new Error('Field "' + field.label + '" must contain valid JSON.'); }
      } else if (field.type === "tags") {
        payload[field.key] = String(raw).split(/[\n,]/).map(item => item.trim()).filter(Boolean);
      } else if (field.type === "date") {
        const day = String(raw).trim();
        payload[field.key] = day ? day + "T00:00:00.000Z" : null;
      } else {
        payload[field.key] = field.nullable && String(raw).trim() === "" ? null : String(raw).trim();
      }
    }
    if (!editing) {
      for (const key of def.keys) {
        if (payload[key] === undefined && values[key] !== undefined) payload[key] = String(values[key]).trim();
      }
    }
    return payload;
  }

  function renderRelated(options = {}) {
    const host = $("#cmsRelated");
    if (!host) return;
    if (options.capture !== false) captureRelatedDrafts(options.except || new Set());
    host.innerHTML = "";
    // Legal/Form task flow shows guidance even for a not-yet-saved record.
    if (state.resource === "tos_versions") { host.innerHTML = tosSectionsHtml(); return; }
    if (state.resource === "commission_forms") { host.innerHTML = formVersionsHtml(); return; }
    if (!state.editing) return;
    if (state.resource === "works") host.innerHTML = creditsHtml(state.editing.work_id);
    else if (state.resource === "services") {
      host.innerHTML = relatedListHtml("service_packages", "Packages", state.editing.service_id)
        + relatedListHtml("service_addons", "Add-ons", state.editing.service_id);
    } else return;
    const banner = relatedDraftBannerHtml();
    if (banner) host.insertAdjacentHTML("afterbegin", banner);
    applyRelatedDraftsToDom();
    relatedDirty = draftsForCurrentParent().length > 0;
    if (cmsSaving) applySaveLock();
    syncCmsFlags();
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
        : "Archived versions are historical and locked — sections cannot be edited, archived or moved. Restore the version to a draft (Status “Draft” + save + confirm) or create a new draft version to make changes.";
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
        <button class="btn alt" type="button" data-legal-edit-form-version="${escapeHtml(row.form_version_id)}" ${row.status === "published" ? "disabled" : ""} ${row.status === "archived" ? 'title="Historical version — content is locked. Open it only to restore it to an editable draft."' : ""}>Edit version</button>
      </div>`).join("");
    return `<section class="cms-related-section" aria-label="Form versions">
      <div class="cms-related-head"><h4>Versions</h4><span>${versions.length} for this form</span>
      <button class="btn alt" type="button" data-legal-create-draft-version>＋ Create draft version</button></div>
      <p class="cms-legal-guidance">Create a draft version, build its fields, then publish it from the Form versions list. Published versions are locked; archived versions are historical and can only be restored to a draft.</p>
      ${rows || '<p class="cms-related-empty">No version yet — the public site uses its built-in static commission form until you publish one.</p>'}
    </section>`;
  }

  function creditsHtml(workId) {
    const credits = (state.data.work_producers || []).filter(row => row.work_id === workId)
      .slice().sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    const credited = new Set(credits.map(row => row.producer_id));
    const available = (state.data.producers || []).filter(row => !credited.has(row.producer_id));
    const parent = currentParent();
    const rows = credits.map(row => `<div class="cms-related-row" data-credit="${escapeHtml(row.producer_id)}"
        data-credit-baseline-role="${escapeHtml(row.credit_role || "Producer")}"
        data-credit-baseline-order="${escapeHtml(row.display_order ?? 0)}">
        <strong>${escapeHtml(producerName(row.producer_id))}</strong>${parent && relatedDrafts.has(creditDraftKey(parent, row.producer_id)) ? '<span class="cms-draft-chip">Unsaved draft</span>' : ""}
        <label>Role <input type="text" data-credit-role value="${escapeHtml(row.credit_role || "Producer")}"></label>
        <label>Order <input type="number" step="1" min="0" data-credit-order value="${escapeHtml(row.display_order ?? 0)}"></label>
        <button class="btn alt" type="button" data-credit-save>Save credit</button>
        <button class="btn alt" type="button" data-credit-remove>Remove</button>
      </div>`).join("");
    const add = available.length ? `<div class="cms-related-row cms-related-add">
        <label>Producer <select data-credit-new-producer data-credit-baseline-producer="${escapeHtml(available[0].producer_id)}" data-credit-baseline-order="${credits.length}">${available.map(row => `<option value="${escapeHtml(row.producer_id)}">${escapeHtml(row.display_name || row.producer_id)}</option>`).join("")}</select></label>${parent && relatedDrafts.has(creditDraftKey(parent, "new")) ? '<span class="cms-draft-chip">Unsaved draft</span>' : ""}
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
      const parent = currentParent();
      const hasDraft = parent && relatedDrafts.has(formDraftKey(parent, resource, row[key]));
      return `<div class="cms-related-row" data-related-row="${escapeHtml(row[key])}">
        <strong>${escapeHtml(def.title(row))}</strong>${hasDraft ? '<span class="cms-draft-chip">Unsaved draft</span>' : ""}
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
    const parent = currentParent();
    const draft = parent
      ? relatedDrafts.get(formDraftKey(parent, resource, record ? record[def.keys[0]] : null)) : null;
    const preset = draft ? { ...(record || { service_id: state.editing.service_id }), ...draft.values }
      : (record || { service_id: state.editing.service_id });
    const fields = fieldsHtml(def, preset, Boolean(record), "rel-" + resource + "-");
    return `<div class="cms-related-form" data-related-form="${resource}" data-related-form-key="${escapeHtml(record ? record[def.keys[0]] : "new")}">
      ${draft ? '<p class="cms-related-draft-note">Unsaved draft restored — save this ' + escapeHtml(def.noun) + ' or discard the draft above. Nothing is saved yet.</p>' : ""}
      <div class="cms-editor-fields">${fields}</div>
      <div class="cms-editor-actions">
        <button class="btn alt" type="button" data-related-cancel>Cancel</button>
        <button class="btn" type="button" data-related-save="${resource}">${record ? "Save " + def.noun : "Add " + def.noun}</button>
      </div>
    </div>`;
  }

  async function refreshRelated(message, except = new Set()) {
    const ok = await loadData({ quiet: true, keepList: true, afterWrite: true });
    renderRelated({ except });
    refreshDirty();
    placeEditorUnderTarget();
    if (ok) {
      setEditorError("");
      if (message) setNotice(message, "success");
    } else {
      // The write succeeded; only the reload failed. Never repeat the write.
      const text = "Saved, but the latest data could not be loaded"
        + (lastLoadError ? " (" + lastLoadError + ")" : "")
        + ". This editor may be stale — Retry refresh only, do not save again.";
      setNotice(text, "error");
      setEditorError(text, true);
      renderStaleBanner();
    }
    return ok;
  }

  // Explicit save of every related draft for the current parent (banner).
  // Payloads are taken before the save lock; each draft is cleared only
  // after its own write succeeds, so a failure keeps the rest intact.
  async function saveRelatedDrafts() {
    captureRelatedDrafts();
    const drafts = draftsForCurrentParent();
    if (!drafts.length) return;
    const parent = currentParent();
    const jobs = [];
    try {
      for (const draft of drafts) {
        if (draft.kind === "form") {
          const def = byId(draft.resource);
          const editing = draft.keyValue === null ? null
            : (state.data[draft.resource] || []).find(row => String(row[def.keys[0]]) === String(draft.keyValue));
          if (draft.keyValue !== null && !editing) {
            throw new Error("That " + def.noun + " no longer exists in the loaded data. Discard the draft or refresh.");
          }
          for (const field of def.fields.filter(item => item.required)) {
            if (!String(draft.values[field.key] ?? "").trim()) {
              relatedForm = { resource: draft.resource, keyValue: draft.keyValue };
              renderRelated();
              const node = $(`[data-related-form="${draft.resource}"] [data-cms-field="${field.key}"]`);
              setNotice("Please complete " + field.label + " in the unsaved " + def.noun + " draft.", "error");
              focusField(node);
              return;
            }
          }
          jobs.push({ draft, resource: draft.resource, method: editing ? "PATCH" : "POST",
            payload: serializeDraftValues(def, draft.values, Boolean(editing)),
            keys: editing ? { [def.keys[0]]: editing[def.keys[0]] } : {} });
        } else if (draft.kind === "credit") {
          jobs.push({ draft, resource: "work_producers", method: "PATCH",
            payload: { credit_role: String(draft.values.credit_role || "").trim() || "Producer",
              display_order: Number.parseInt(draft.values.display_order, 10) || 0 },
            keys: { work_id: parent.key, producer_id: draft.keyValue } });
        } else {
          jobs.push({ draft, resource: "work_producers", method: "POST",
            payload: { work_id: parent.key, producer_id: draft.values.producer_id,
              credit_role: String(draft.values.credit_role || "").trim() || "Producer",
              display_order: Number.parseInt(draft.values.display_order, 10) || 0 },
            keys: {} });
        }
      }
    } catch (error) {
      setNotice(error.message, "error");
      setEditorError(error.message);
      return;
    }
    const cleared = new Set();
    setCmsSaving(true);
    try {
      for (const job of jobs) {
        await api(job.resource, job.method, job.payload, job.keys);
        relatedDrafts.delete(job.draft.key);
        cleared.add(job.draft.key);
        if (job.draft.kind === "form" && relatedForm
          && relatedForm.resource === job.draft.resource
          && String(relatedForm.keyValue) === String(job.draft.keyValue)) relatedForm = null;
      }
      await refreshRelated("Related draft saved.", cleared);
    } catch (error) {
      setNotice(error.message, "error");
      setEditorError(error.message);
      renderRelated({ except: cleared });
    } finally {
      refreshDirty();
      setCmsSaving(false);
    }
  }

  function discardRelatedDrafts() {
    captureRelatedDrafts();
    const drafts = draftsForCurrentParent();
    if (!drafts.length) return;
    if (!window.confirm("Discard the unsaved related draft ("
      + drafts.map(d => d.label).join(", ") + ")? This cannot be undone.")) return;
    const keys = new Set(drafts.map(d => d.key));
    drafts.forEach(d => relatedDrafts.delete(d.key));
    if (relatedForm) {
      const parent = currentParent();
      if (parent && keys.has(formDraftKey(parent, relatedForm.resource, relatedForm.keyValue))) {
        relatedForm = null;
      }
    }
    renderRelated({ except: keys });
    setEditorError("");
    setNotice("Related draft discarded.", "info");
    refreshDirty();
  }

  function backToRelatedDraft() {
    captureRelatedDrafts();
    const drafts = draftsForCurrentParent();
    if (!drafts.length) return;
    const formDraft = drafts.find(d => d.kind === "form");
    if (formDraft && (!relatedForm || relatedForm.resource !== formDraft.resource
      || String(relatedForm.keyValue) !== String(formDraft.keyValue))) {
      relatedForm = { resource: formDraft.resource, keyValue: formDraft.keyValue };
      renderRelated();
    }
    const host = $("#cmsRelated");
    const target = $("[data-related-form] [data-cms-field]:not([disabled])", host)
      || $$("[data-credit]", host).find(row =>
        drafts.some(d => d.kind === "credit" && String(d.keyValue) === row.dataset.credit))
        ?.querySelector("[data-credit-role]")
      || $("[data-credit-new-producer]", host);
    if (target) {
      target.scrollIntoView({ block: "nearest" });
      target.focus({ preventScroll: true });
    }
    setNotice("Back to the unsaved related draft — save it or discard it when ready.", "info");
  }

  async function relatedAction(event) {
    const host = $("#cmsRelated");
    if (!host || !state.editing) return;
    if (cmsSaving) { blockedWhileSaving(); return; }
    const parent = currentParent();
    const workId = state.editing.work_id;
    const serviceId = state.editing.service_id;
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
    const draftSave = event.target.closest("[data-related-draft-save]");
    const draftDiscard = event.target.closest("[data-related-draft-discard]");
    const draftBack = event.target.closest("[data-related-draft-back]");

    if (draftSave) { await saveRelatedDrafts(); return; }
    if (draftDiscard) { discardRelatedDrafts(); return; }
    if (draftBack) { backToRelatedDraft(); return; }

    if (legalEditSection || legalAddSection || legalEditFormVersion || legalCreateDraft) {
      if (!confirmLeaveIfDirty()) return;
      try {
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
      } catch (error) {
        setNotice(error.message, "error");
        setEditorError(error.message);
      }
      refreshDirty();
      return;
    }

    // Non-write related navigation: capture first, never wipe a draft.
    if (relAdd || relEdit || relCancel) {
      captureRelatedDrafts();
      if (relCancel) {
        const key = parent && relatedForm
          ? formDraftKey(parent, relatedForm.resource, relatedForm.keyValue) : null;
        if (key && relatedDrafts.has(key)) {
          showRelatedGuard("Unsaved related draft — save it, discard it, or keep editing. Cancel will not discard it.");
          return;
        }
        relatedForm = null;
      } else if (relAdd) {
        const resource = relAdd.dataset.relatedAdd;
        const closing = relatedForm && relatedForm.resource === resource && relatedForm.keyValue === null;
        if (closing && parent && relatedDrafts.has(formDraftKey(parent, resource, null))) {
          showRelatedGuard("Unsaved related draft — save it, discard it, or keep editing.");
          return;
        }
        relatedForm = closing ? null : { resource, keyValue: null };
      } else {
        const resource = relEdit.dataset.relatedEdit;
        const keyValue = relEdit.dataset.relatedKey;
        const closing = relatedForm && relatedForm.resource === resource
          && String(relatedForm.keyValue) === String(keyValue);
        if (closing && parent && relatedDrafts.has(formDraftKey(parent, resource, keyValue))) {
          showRelatedGuard("Unsaved related draft — save it, discard it, or keep editing.");
          return;
        }
        relatedForm = closing ? null : { resource, keyValue };
      }
      renderRelated();
      refreshDirty();
      return;
    }

    if (!creditAdd && !creditSave && !creditRemove && !relArchive && !relSave) return;

    // Write actions: extract payload/keys and confirm BEFORE the lock,
    // because serialize skips disabled nodes (R-09).
    captureRelatedDrafts();
    let job = null;
    let clearedKey = null;
    let successMessage = "";
    if (creditAdd) {
      job = { resource: "work_producers", method: "POST", keys: {}, payload: {
        work_id: workId,
        producer_id: $("[data-credit-new-producer]", host).value,
        credit_role: $("[data-credit-new-role]", host).value.trim() || "Producer",
        display_order: Number.parseInt($("[data-credit-new-order]", host).value, 10) || 0
      } };
      clearedKey = parent ? creditDraftKey(parent, "new") : null;
      successMessage = "Credit added.";
    } else if (creditSave) {
      const row = creditSave.closest("[data-credit]");
      job = { resource: "work_producers", method: "PATCH",
        keys: { work_id: workId, producer_id: row.dataset.credit },
        payload: {
          credit_role: $("[data-credit-role]", row).value.trim() || "Producer",
          display_order: Number.parseInt($("[data-credit-order]", row).value, 10) || 0
        } };
      clearedKey = parent ? creditDraftKey(parent, row.dataset.credit) : null;
      successMessage = "Credit saved.";
    } else if (creditRemove) {
      const row = creditRemove.closest("[data-credit]");
      if (parent && relatedDrafts.has(creditDraftKey(parent, row.dataset.credit))) {
        showRelatedGuard("Unsaved credit draft — save it or discard it before removing this credit.");
        return;
      }
      if (!window.confirm("Are you sure you want to remove this producer credit?")) return;
      job = { resource: "work_producers", method: "DELETE", payload: {},
        keys: { work_id: workId, producer_id: row.dataset.credit } };
      successMessage = "Credit link removed.";
    } else if (relArchive) {
      const resource = relArchive.dataset.relatedArchive;
      const def = byId(resource);
      if (parent && relatedDrafts.has(formDraftKey(parent, resource, relArchive.dataset.relatedKey))) {
        showRelatedGuard("Unsaved " + def.noun + " draft — save it or discard it before archiving.");
        return;
      }
      if (!window.confirm("Are you sure you want to archive this " + def.noun + "?")) return;
      job = { resource, method: "DELETE", payload: {},
        keys: { [def.keys[0]]: relArchive.dataset.relatedKey } };
      successMessage = "Record archived. Its data remains in the database.";
    } else if (relSave) {
      const resource = relSave.dataset.relatedSave;
      const def = byId(resource);
      const form = relSave.closest("[data-related-form]");
      const editing = relatedForm && relatedForm.keyValue !== null
        ? (state.data[resource] || []).find(row => String(row[def.keys[0]]) === String(relatedForm.keyValue))
        : null;
      let payload;
      try { payload = serializeFields(def, form, Boolean(editing)); }
      catch (error) { setNotice(error.message, "error"); setEditorError(error.message); return; }
      for (const field of def.fields.filter(item => item.required)) {
        const node = $(`[data-cms-field="${field.key}"]`, form);
        if (!node || !String(node.value || "").trim()) {
          setNotice("Please complete " + field.label + ".", "error");
          focusField(node);
          return;
        }
      }
      job = { resource, method: editing ? "PATCH" : "POST", payload,
        keys: editing ? { [def.keys[0]]: editing[def.keys[0]] } : {} };
      clearedKey = parent ? formDraftKey(parent, resource, relatedForm ? relatedForm.keyValue : null) : null;
      successMessage = def.noun[0].toUpperCase() + def.noun.slice(1) + " saved successfully.";
    }

    const cleared = new Set(clearedKey ? [clearedKey] : []);
    setCmsSaving(true);
    try {
      await api(job.resource, job.method, job.payload, job.keys);
      if (clearedKey) relatedDrafts.delete(clearedKey);
      if (relSave) relatedForm = null;
      if (relArchive && relatedForm && relatedForm.resource === job.resource
        && String(relatedForm.keyValue) === String(Object.values(job.keys)[0])) relatedForm = null;
      await refreshRelated(successMessage, cleared);
    } catch (error) {
      // Failure: draft + controls come back exactly as they were.
      setNotice(error.message, "error");
      setEditorError(error.message);
      renderRelated();
    } finally {
      refreshDirty();
      setCmsSaving(false);
    }
  }

  // Switch collection and open its editor (legal flow / create-first reuse).
  // Caller confirms leaving a dirty editor first when needed.
  function switchResource(resource, record = null, preset = null) {
    closeEditor();
    const searchBox = $("#cmsSearch");
    if (searchBox) searchBox.value = "";
    resetStage5Filters();
    state.resource = resource;
    renderRecords();
    openEditor(record, preset);
  }

  function applyUploadStatuses() {
    const identity = editorIdentity();
    $$("#cmsEditorFields [data-upload-status]").forEach(status => {
      const field = status.dataset.uploadStatus;
      const input = $(`#cmsEditorFields [data-cms-field="${field}"]`);
      const pending = pendingUploads.get(editorSession + "|main|" + field);
      if (pending && pending.count > 0) {
        status.dataset.uploadState = "uploading";
        status.textContent = "Uploading… Save is disabled until it finishes.";
      } else if (uploadedUnsaved.has(editorSession + "|" + field)) {
        status.dataset.uploadState = "uploaded";
        status.textContent = "Uploaded — not saved yet. The previous file stays in place until you Save this record.";
      } else if (input && savedUploads.get(identity + "|" + field)
        && savedUploads.get(identity + "|" + field) === input.value) {
        status.dataset.uploadState = "saved";
        status.textContent = "Saved — this file is saved on the record.";
      }
    });
  }

  function openEditor(record = null, preset = null) {
    editorSession += 1; // R-08: uploads from a previous editor never apply here
    const def = activeDefinition();
    const values = record || preset || {};
    state.editing = record ? { ...record } : null;
    state.editorTarget = record ? Object.fromEntries(def.keys.map(key => [key, record[key]])) : null;
    $("#cmsEditorTitle").textContent = record ? "Edit " + def.noun : "Add " + def.noun;
    const saveButton = $("#cmsSaveRecord");
    if (saveButton) saveButton.textContent = "Save " + def.noun;
    setEditorError("");
    const useOC = def.id === "producers" && window.mountOCEditor && window.PVOC;
    const fields = useOC ? { ...values, appearance: { ...values.appearance } } : values;
    if (useOC) delete fields.appearance.oc_gallery;
    $("#cmsEditorFields").innerHTML = fieldsHtml(def, fields, Boolean(record));
    if (useOC) window.mountOCEditor($("#cmsEditorFields"), values.appearance?.oc_gallery);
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
      badge.textContent = status;
      badge.dataset.status = String(status).toLowerCase().replace(/[^a-z]+/g, "-");
    }
    relatedForm = null;
    renderRelated();
    applyUploadStatuses();
    applyUploadSaveLock();
    $("#cmsEditor").classList.remove("hidden");
    document.body.classList.add("cms-editor-open");
    placeEditorUnderTarget();
    resetDirtyBaseline();
    const firstField = $("#cmsEditorFields [data-cms-field]:not([disabled])");
    if (firstField && window.innerWidth > 560) firstField.focus({ preventScroll: true });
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
    const oc = $("#cmsEditorFields [data-oc-value]");
    if (def.id === "producers" && oc?.value) {
      payload.appearance = { ...payload.appearance, oc_gallery: JSON.parse(oc.value) };
    }
    // Legacy video link is read-only: saving a work must never clear
    // or change the old video_url, whatever the editor rendered.
    if (def.id === "works" && state.editing) {
      payload.video_url = state.editing.video_url ?? "";
    }
    return payload;
  }

  // R-19 save-time locking (defense in depth behind the Stage 8 dialogs;
  // still admin-UI enforcement only — server-side legal locking is a
  // known separate issue). Returns a blocking message or null.
  function legalSaveBlock(resource, editing, payload) {
    const versions = ["tos_versions", "commission_form_versions"];
    if (resource === "tos_sections") {
      const parentOf = id => (state.data.tos_versions || [])
        .find(row => String(row.tos_version_id) === String(id));
      if (editing) {
        const original = parentOf(editing.tos_version_id);
        if (!original || original.status !== "draft") {
          return "This section belongs to a published or archived Terms version and is locked — "
            + "it cannot be edited or moved here. Nothing was written.";
        }
      }
      const target = parentOf(payload.tos_version_id);
      if (!target || target.status !== "draft") {
        return "Sections can only be saved inside a draft Terms version. Nothing was written.";
      }
      return null;
    }
    if (!versions.includes(resource)) return null;
    if (editing && editing.status === "published") {
      return "Published versions are locked and cannot be re-saved here. "
        + "Create a new draft version to make changes. Nothing was written.";
    }
    if (editing && editing.status === "archived") {
      if (payload.status !== "draft") {
        return "Historical versions are locked. The only save allowed is restoring to draft "
          + "(Status “Draft”, confirmed, with no other change). Nothing was written.";
      }
      const sameValue = (key, a, b) => {
        if (key === "schema") return JSON.stringify(a || {}) === JSON.stringify(b || {});
        if (key === "effective_at" || key === "published_at") {
          return String(a || "").slice(0, 10) === String(b || "").slice(0, 10);
        }
        const norm = v => v === null || v === undefined ? "" : String(v).trim();
        return norm(a) === norm(b);
      };
      const changed = Object.keys(payload)
        .filter(key => key !== "status" && !sameValue(key, payload[key], editing[key]));
      if (changed.length) {
        return "Restore first, edit after: restoring a historical version to draft cannot carry "
          + "other changes (" + changed.join(", ") + ") in the same save. Nothing was written.";
      }
      return null;
    }
    if (!editing && payload.status && payload.status !== "draft") {
      return payload.status === "published"
        ? "New versions start as drafts. Save the draft, then use Publish in the list. Nothing was written."
        : "New versions start as drafts and cannot be created as archived history. Nothing was written.";
    }
    if (editing && editing.status === "draft" && payload.status === "published") {
      return "Use the Publish action in the list to go live — saving cannot publish directly. Nothing was written.";
    }
    return null;
  }

  async function saveEditor() {
    if (cmsSaving) return; // double submit
    captureRelatedDrafts();
    if (draftsForCurrentParent().length) {
      showRelatedGuard("Unsaved related draft — save it, discard it, or keep editing before saving this record.");
      return;
    }
    if (blockedWhileUploading()) return;
    const def = activeDefinition();
    const resource = state.resource;
    const editing = state.editing ? { ...state.editing } : null;
    const session = editorSession;
    // R-09: payload + keys are taken BEFORE the lock disables controls.
    let payload;
    try { payload = serializeEditor(); }
    catch (error) { setNotice(error.message, "error"); setEditorError(error.message); return; }
    const legalBlock = legalSaveBlock(resource, editing, payload);
    if (legalBlock) { setNotice(legalBlock, "error"); setEditorError(legalBlock); return; }
    for (const field of def.fields.filter(item => item.required)) {
      const node = $(`[data-cms-field="${field.key}"]`, $("#cmsEditorFields"));
      if (!node || !String(node.value || "").trim()) {
        setNotice("Please complete " + field.label + ".", "error");
        setEditorError("Please complete " + field.label + ".");
        focusField(node);
        return;
      }
    }
    const keys = editing ? Object.fromEntries(def.keys.map(key => [key, editing[key]])) : {};
    const identity = editorIdentity(resource, editing, payload);
    const saveButton = $("#cmsSaveRecord");
    setCmsSaving(true);
    saveButton.textContent = "Saving…";
    setEditorError("");
    try {
      await api(resource, editing ? "PATCH" : "POST", payload, keys);
      // Uploaded becomes Saved only now, after the write succeeds. The
      // previous asset was never auto-deleted before this save.
      uploadedUnsaved.forEach((url, key) => {
        if (key.startsWith(session + "|")) {
          savedUploads.set(identity + "|" + key.split("|")[1], url);
        }
      });
      setDirty(false, true); // saved: closing must not ask to confirm
      closeEditor();
      const refreshed = await loadData({ quiet: true, keepList: true, afterWrite: true });
      if (refreshed) {
        setNotice(def.noun[0].toUpperCase() + def.noun.slice(1) + " saved successfully.", "success");
      } else {
        setNotice("Saved, but the latest data could not be loaded"
          + (lastLoadError ? " (" + lastLoadError + ")" : "")
          + ". This list may be stale — use Retry refresh, do not save again.", "error");
        renderStaleBanner();
      }
    } catch (error) {
      // Failure (incl. session expired): draft + uploaded state intact,
      // controls restored to their original disabled state in finally.
      setNotice(error.message, "error");
      setEditorError(error.message);
      refreshDirty();
    } finally {
      saveButton.textContent = "Save " + def.noun;
      setCmsSaving(false);
    }
  }

  async function archiveRecord(index) {
    if (cmsSaving) return;
    const def = activeDefinition();
    const resource = state.resource;
    const record = activeRecords()[index];
    if (!record) return;
    // R-19/R-18 archive locking, re-checked here behind the dialogs.
    if (resource === "tos_sections") {
      const parent = (state.data.tos_versions || [])
        .find(row => String(row.tos_version_id) === String(record.tos_version_id));
      if (!parent || parent.status !== "draft") {
        setNotice("Sections of a published or archived Terms version are locked and cannot be archived here. Nothing was written.", "error");
        return;
      }
    }
    if (["tos_versions", "commission_form_versions"].includes(resource) && record.status === "archived") {
      setNotice("This version is already archived history and stays as it is. Nothing was written.", "error");
      return;
    }
    if (["tos_versions", "commission_form_versions"].includes(resource)
      && record.status === "published" && publishUncertain) {
      setNotice("Publish state is uncertain — verify with Retry refresh in the warning banner before archiving a live version.", "error");
      renderPublishBanner();
      return;
    }
    captureRelatedDrafts();
    const parentKey = resource === "works" ? record.work_id
      : resource === "services" ? record.service_id : null;
    if (parentKey && draftsForParent(resource, parentKey).length
      && !(currentParent() && currentParent().resource === resource
        && String(currentParent().key) === String(parentKey))) {
      setNotice("Unsaved related draft exists for this record — reopen it to save or discard the draft first.", "error");
      return;
    }
    const action = resource === "work_producers" ? "remove this producer credit" : "archive this " + def.noun;
    /* L-4: archiving a live legal version already went through the
       Stage 8 impact dialog for this exact record — that explicit
       confirmation replaces this generic native one (never both).
       Every other archive path keeps the native confirm. */
    const stage8Confirmed = ["tos_versions", "commission_form_versions"].includes(resource)
      && record.status === "published"
      && window.__pvArchiveConfirmed === resource + ":" + String(record[def.keys[0]]);
    if (!stage8Confirmed && !window.confirm("Are you sure you want to " + action + "?")) return;
    const keys = Object.fromEntries(def.keys.map(key => [key, record[key]]));
    setCmsSaving(true);
    try {
      await api(resource, "DELETE", {}, keys);
      closeEditor();
      const refreshed = await loadData({ quiet: true, keepList: true, afterWrite: true });
      if (refreshed) {
        setNotice(resource === "work_producers" ? "Credit link removed." : "Record archived. Its data remains in the database.", "success");
      } else {
        setNotice("Archived, but the latest data could not be loaded"
          + (lastLoadError ? " (" + lastLoadError + ")" : "")
          + ". This list may be stale — use Retry refresh.", "error");
        renderStaleBanner();
      }
    } catch (error) {
      setNotice(error.message, "error");
      setEditorError(error.message);
    } finally {
      setCmsSaving(false);
    }
  }

  async function createNextVersion(index) {
    if (cmsSaving) return;
    const record = activeRecords()[index];
    if (!record) return;
    setCmsSaving(true);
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
        const refreshed = await loadData({ quiet: true, keepList: true, afterWrite: true });
        state.resource = "tos_versions";
        renderRecords();
        const draft = refreshed ? (state.data.tos_versions || []).find(row => row.tos_version_id === next.tos_version_id) : null;
        if (draft) openEditor(draft);
        if (refreshed) setNotice("Draft Terms v" + version + " created with a copy of the previous sections. Edit the draft sections below, then publish.", "success");
        else { setNotice("Draft Terms v" + version + " created, but the latest data could not be loaded" + (lastLoadError ? " (" + lastLoadError + ")" : "") + ". This list may be stale — use Retry refresh, do not create it again.", "error"); renderStaleBanner(); }
      } else {
        const siblings = (state.data.commission_form_versions || []).filter(row => row.form_id === record.form_id);
        const version = Math.max(0, ...siblings.map(row => Number(row.version_number) || 0)) + 1;
        const latest = siblings.slice().sort((a,b) => Number(b.version_number)-Number(a.version_number))[0];
        const created = await api("commission_form_versions", "POST", {
          form_id: record.form_id, version_number: version, status: "draft",
          schema: latest?.schema || JSON.parse(byId("commission_form_versions").fields.find(field => field.key === "schema").default)
        });
        const refreshed = await loadData({ quiet: true, keepList: true, afterWrite: true });
        state.resource = "commission_form_versions";
        renderRecords();
        const draft = refreshed ? (state.data.commission_form_versions || []).find(row =>
          row.form_version_id === created.data?.form_version_id
          || (row.form_id === record.form_id && Number(row.version_number) === version)) : null;
        if (draft) openEditor(draft);
        if (refreshed) setNotice("Draft form v" + version + " created. Build its fields below, then publish it when ready.", "success");
        else { setNotice("Draft form v" + version + " created, but the latest data could not be loaded" + (lastLoadError ? " (" + lastLoadError + ")" : "") + ". This list may be stale — use Retry refresh, do not create it again.", "error"); renderStaleBanner(); }
      }
    } catch (error) { setNotice(error.message, "error"); }
    finally { setCmsSaving(false); }
  }

  // R-18 publish sequence: archive current live, then publish the saved
  // draft — two separate writes, so every failure is verified with a
  // fresh GET before anything else is attempted. No blind recovery, no
  // blind retry: recovery (re-publishing the previous live version) runs
  // once, only when GET proves no version is live and the draft did not
  // publish. When the live state cannot be proven, a persistent warning
  // banner blocks further publishing until a GET-only Retry refresh
  // verifies it. Unsaved editor values are never touched here.
  async function publishVersion(index) {
    if (cmsSaving || publishInFlight) return; // double submit
    const record = activeRecords()[index];
    if (!record || record.status !== "draft") return;
    const resource = state.resource;
    const versions = state.data[resource] || [];
    if (publishUncertain) {
      setNotice("Publish state is uncertain — verify with Retry refresh in the warning banner before publishing again.", "error");
      renderPublishBanner();
      return;
    }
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
    const scope = publishScope(resource, record);
    const current = versions.find(row => row.status === "published" && scope(row)) || null;
    const label = versionLabel(resource, record);
    const currentLabel = current ? versionLabel(resource, current) : "";
    const scopeLabel = publishScopeLabel(resource, record);
    const uncertainInfo = message => ({
      resource, recordKey: versionKeyValue(resource, record),
      currentKey: current ? versionKeyValue(resource, current) : null,
      serviceId: record.service_id ?? null, formId: record.form_id, scopeLabel, message
    });
    const liveText = verified => verified.live.length
      ? verified.live.map(row => versionLabel(resource, row)).join(", ") + " is live now (verified)."
      : "No version is live for " + scopeLabel + " right now (verified).";

    // Recovery runs at most once, and only on GET proof that nothing is
    // live and the draft did not publish. Its own failure is surfaced in
    // the persistent banner — never swallowed.
    async function recoverPreviousLive(reason) {
      try {
        await api(resource, "PATCH", { status: "published" }, versionKey(resource, current));
      } catch (recoveryError) {
        const message = reason + " Restoring the previous live version (" + currentLabel
          + ") also failed: " + recoveryError.message
          + " Which version is live cannot be confirmed from here — do not publish again until "
          + "Retry refresh verifies the state. Your draft and any unsaved editor changes are untouched.";
        setPublishUncertain(uncertainInfo(message));
        setNotice("Publish needs attention — see the warning banner above the list.", "error");
        return;
      }
      const verified = await verifyPublishState(resource, record, current);
      if (!verified.ok) {
        const message = reason + " The previous live version (" + currentLabel
          + ") was asked to go live again, but the latest data could not be loaded"
          + (lastLoadError ? " (" + lastLoadError + ")" : "")
          + ", so who is live is unconfirmed. Retry refresh (read-only) before publishing again.";
        setPublishUncertain(uncertainInfo(message));
        setNotice("Publish needs attention — see the warning banner above the list.", "error");
        renderStaleBanner();
        return;
      }
      if (verified.current && verified.current.status === "published") {
        const message = reason + " The previous live version was restored: " + liveText(verified)
          + " The draft was not published; fix the cause, then publish it again from the list.";
        setPublishWarning("Publish failed — previous version restored.", message);
        setNotice("Publish needs attention — see the warning banner above the list.", "error");
        return;
      }
      const message = reason + " Recovery did not restore the previous version. " + liveText(verified)
        + " Publish the intended draft from the list when you are ready — nothing was published automatically.";
      setPublishWarning("Publish failed — check what is live.", message);
      setNotice("Publish needs attention — see the warning banner above the list.", "error");
    }

    // Shared ending for a failed publish step (archive already applied,
    // or no previous live version): verify first, then decide.
    async function handlePublishStepFailure(error, archivedCurrent) {
      if (isSessionExpired(error)) {
        const message = "Session expired (401) while publishing " + label + ". No retry was attempted. "
          + (archivedCurrent
            ? "The previous live version (" + currentLabel + ") had already been archived, and the new "
              + "version was rejected, so who is live must be verified. "
            : "The publish request was rejected, so who is live must be verified. ")
          + "Sign in again, then use Retry refresh (read-only). Your draft and any unsaved editor "
          + "changes are untouched.";
        setPublishUncertain(uncertainInfo(message));
        setNotice("Publish needs attention — see the warning banner above the list.", "error");
        return;
      }
      const verified = await verifyPublishState(resource, record, current);
      if (!verified.ok) {
        const message = "Publishing " + label + " failed (" + error.message + ") and the latest data "
          + "could not be loaded" + (lastLoadError ? " (" + lastLoadError + ")" : "")
          + ", so which version is live cannot be confirmed. No blind retry or recovery was attempted. "
          + "Use Retry refresh (read-only); publishing stays blocked until the state is verified.";
        setPublishUncertain(uncertainInfo(message));
        setNotice("Publish needs attention — see the warning banner above the list.", "error");
        renderStaleBanner();
        return;
      }
      if (verified.draft && verified.draft.status === "published") {
        // The request actually applied (e.g. connection dropped after).
        publishWarning = null;
        renderPublishBanner();
        setNotice(label + " is published — verified after the connection problem. "
          + (current ? "Previous published version archived." : ""), "success");
        return;
      }
      if (verified.live.length) {
        const message = "Publishing " + label + " did not take effect (" + error.message + "). "
          + liveText(verified) + " Nothing was changed by recovery because a version is live.";
        setPublishWarning("Publish did not take effect.", message);
        setNotice("Publish needs attention — see the warning banner above the list.", "error");
        return;
      }
      if (current && verified.current && verified.current.status === "archived"
        && verified.draft && verified.draft.status === "draft") {
        await recoverPreviousLive("Publishing " + label + " failed (" + error.message + ").");
        return;
      }
      const message = "Publishing " + label + " failed (" + error.message + "). " + liveText(verified)
        + " The draft is still a draft; publish it again from the list when ready.";
      setPublishWarning("Publish failed.", message);
      setNotice("Publish needs attention — see the warning banner above the list.", "error");
    }

    publishInFlight = true;
    syncPublishFlags(); // L-3: Stage 8 must not reopen the publish dialog mid-sequence
    setCmsSaving(true);
    try {
      let archivedCurrent = false;
      if (current) {
        try {
          await api(resource, "PATCH", { status: "archived" }, versionKey(resource, current));
          archivedCurrent = true;
        } catch (error) {
          // Archive step failed: publish is NOT attempted and there is no
          // blind recovery — verify who is actually live first.
          if (isSessionExpired(error)) {
            const message = "Session expired (401) before publishing " + label + ". The publish was "
              + "not attempted and no retry was made. Sign in again, then use Retry refresh "
              + "(read-only) to verify who is live. Your draft and any unsaved editor changes are untouched.";
            setPublishUncertain(uncertainInfo(message));
            setNotice("Publish needs attention — see the warning banner above the list.", "error");
            return;
          }
          const verified = await verifyPublishState(resource, record, current);
          if (!verified.ok) {
            const message = "Archiving the current live version (" + currentLabel + ") "
              + (isDefiniteFailure(error) ? "failed" : "may or may not have been applied — the connection dropped")
              + " (" + error.message + "), publishing was not attempted, and the latest data could "
              + "not be loaded" + (lastLoadError ? " (" + lastLoadError + ")" : "")
              + ". Which version is live cannot be confirmed. Use Retry refresh (read-only); "
              + "publishing stays blocked until the state is verified.";
            setPublishUncertain(uncertainInfo(message));
            setNotice("Publish needs attention — see the warning banner above the list.", "error");
            renderStaleBanner();
            return;
          }
          if (verified.current && verified.current.status === "published") {
            const message = "Archiving the current live version failed (" + error.message
              + "), so publishing was not attempted. " + liveText(verified)
              + " The draft is unchanged; try publishing again when the cause is fixed.";
            setPublishWarning("Publish stopped before it started.", message);
            setNotice("Publish needs attention — see the warning banner above the list.", "error");
            return;
          }
          if (!verified.live.length && verified.draft && verified.draft.status === "draft") {
            const message = "Archiving the current live version (" + currentLabel + ") was applied, "
              + "but publishing " + label + " was not attempted because the archive request reported "
              + "an error (" + error.message + "). " + liveText(verified)
              + " Publish the draft from the list when you are ready — nothing was published automatically.";
            setPublishWarning("No version is live — publish was not attempted.", message);
            setNotice("Publish needs attention — see the warning banner above the list.", "error");
            return;
          }
          const message = "Archiving the current live version reported an error (" + error.message
            + ") and publishing was not attempted. " + liveText(verified);
          setPublishWarning("Publish stopped — check what is live.", message);
          setNotice("Publish needs attention — see the warning banner above the list.", "error");
          return;
        }
      }
      try {
        await api(resource, "PATCH", { status: "published", published_at: new Date().toISOString(), ...(resource === "tos_versions" && !record.effective_at ? { effective_at: new Date().toISOString() } : {}) }, versionKey(resource, record));
      } catch (error) {
        await handlePublishStepFailure(error, archivedCurrent);
        return;
      }
      const verified = await verifyPublishState(resource, record, current);
      if (!verified.ok) {
        const message = label + " was sent to publish, but the latest data could not be loaded"
          + (lastLoadError ? " (" + lastLoadError + ")" : "")
          + ", so the result is unconfirmed. Do not publish again — use Retry refresh (read-only) "
          + "to verify who is live.";
        setPublishUncertain(uncertainInfo(message));
        setNotice("Publish needs attention — see the warning banner above the list.", "error");
        renderStaleBanner();
        return;
      }
      if (verified.draft && verified.draft.status === "published") {
        publishWarning = null;
        renderPublishBanner();
        setNotice("Version published successfully. " + (current ? "Previous published version archived. " : "")
          + liveText(verified), "success");
        return;
      }
      const message = "The publish request for " + label + " reported success, but verification does "
        + "not show it live. " + liveText(verified)
        + " Check the list before publishing again — nothing else was attempted automatically.";
      setPublishWarning("Publish result needs checking.", message);
      setNotice("Publish needs attention — see the warning banner above the list.", "error");
    } finally {
      publishInFlight = false;
      syncPublishFlags();
      setCmsSaving(false);
      renderPublishBanner();
    }
  }

  function bindEvents() {
    // Stage 5: section tabs, filters, sort, grid/list, retry, clear.
    $("#cmsStage5Tools")?.addEventListener("click", event => {
      const section = event.target.closest("[data-s5-section]");
      if (section) {
        const resource = section.dataset.s5Section;
        if (resource === state.resource) return;
        if (blockedWhileSaving() || !confirmLeaveIfDirty()) return;
        closeEditor();
        const searchBox = $("#cmsSearch");
        if (searchBox) searchBox.value = "";
        resetStage5Filters();
        state.resource = resource;
        setNotice("");
        renderRecords();
        return;
      }
      const mode = event.target.closest("[data-s5-view]");
      if (mode) {
        view.worksMode = mode.dataset.s5View === "list" ? "list" : "grid";
        try { localStorage.setItem("pv_admin_works_view", view.worksMode); } catch {}
        renderRecords();
      }
    });
    $("#cmsStage5Tools")?.addEventListener("change", event => {
      const node = event.target;
      if (node.matches("[data-s5-status]")) view.status = node.value;
      else if (node.matches("[data-s5-category]")) view.category = node.value;
      else if (node.matches("[data-s5-producer]")) view.producer = node.value;
      else if (node.matches("[data-s5-featured]")) view.featuredOnly = node.checked;
      else if (node.matches("[data-s5-sort]")) view.sort = node.value;
      else return;
      renderRecords();
      const again = $("#cmsStage5Tools " + (node.dataset.s5Status !== undefined ? "[data-s5-status]"
        : node.dataset.s5Category !== undefined ? "[data-s5-category]"
        : node.dataset.s5Producer !== undefined ? "[data-s5-producer]"
        : node.dataset.s5Featured !== undefined ? "[data-s5-featured]" : "[data-s5-sort]"));
      if (again) again.focus({ preventScroll: true });
    });
    // Sidebar Portfolio / Services / Producers open their own resource.
    $$("#sidebar [data-shell-route]").forEach(button => {
      const route = button.dataset.shellRoute;
      const resource = { portfolio: "works", services: "services", producers: "producers" }[route];
      if (!resource) return;
      button.addEventListener("click", () => {
        setTimeout(() => {
          if (blockedWhileSaving()) return;
          if (state.resource === resource) { renderRecords(); return; }
          captureRelatedDrafts();
          if (draftsForCurrentParent().length) {
            showRelatedGuard("Unsaved related draft — save it, discard it, or keep editing before switching section.");
            return;
          }
          closeEditor();
          const searchBox = $("#cmsSearch");
          if (searchBox) searchBox.value = "";
          resetStage5Filters();
          state.resource = resource;
          setNotice("");
          if (state.loaded) renderRecords();
          else loadData();
        }, 0);
      });
    });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || cmsSaving) return;
      // R5-03: an overlay above the drawer owns Escape (it closes itself).
      const overlayOpen = ["#cmdOverlay", "#mediaOverlay"].some(sel => {
        const el = $(sel);
        return el && !el.hidden;
      });
      if (overlayOpen) return;
      if (document.body.classList.contains("cms-editor-open") && confirmLeaveIfDirty()) closeEditor();
      // Capture: the overlay handlers (bubble) close their overlay first,
      // so overlay state must be read before they run.
    }, true);
    $("#cmsEditorScrim")?.addEventListener("click", () => {
      if (!cmsSaving && confirmLeaveIfDirty()) closeEditor();
    });
    $("#cmsEditor")?.addEventListener("click", event => {
      if (event.target.closest("[data-media-pick-for]") && cmsSaving) {
        event.preventDefault();
        event.stopPropagation();
        blockedWhileSaving();
        return;
      }
      if (event.target.closest("[data-cms-retry-refresh]")) {
        if (blockedWhileSaving()) return;
        loadData({ quiet: true, keepList: true }).then(ok => {
          if (ok) { setEditorError(""); renderRelated(); refreshDirty(); setNotice("Records are up to date.", "success"); }
          else {
            setNotice("Still could not load the latest data (" + lastLoadError + "). This editor may be stale — Retry refresh only, do not save again.", "error");
            renderStaleBanner();
          }
        });
      }
    });
    $("#cmsResourceNav").addEventListener("click", event => {
      const button = event.target.closest("[data-cms-resource]");
      if (!button) return;
      if (state.resource !== button.dataset.cmsResource) {
        if (blockedWhileSaving() || !confirmLeaveIfDirty()) return;
        closeEditor();
        const searchBox = $("#cmsSearch");
        if (searchBox) searchBox.value = "";
        resetStage5Filters();
      }
      state.resource = button.dataset.cmsResource;
      renderRecords();
    });
    $("#cmsRecords").addEventListener("click", event => {
      const edit = event.target.closest("[data-cms-edit]");
      const archive = event.target.closest("[data-cms-archive]");
      const publish = event.target.closest("[data-cms-publish]");
      const nextVersion = event.target.closest("[data-cms-next-version]");
      if (event.target.closest("[data-cms-retry]")) {
        if (blockedWhileSaving()) return;
        loadData({ quiet: true, keepList: true }).then(ok => {
          if (ok) {
            setEditorError("");
            if (document.body.classList.contains("cms-editor-open")) renderRelated();
            refreshDirty();
            setNotice("Records are up to date.", "success");
          } else {
            setNotice("Still could not load the latest data (" + lastLoadError + "). This list may be stale — Retry refresh only, do not save again.", "error");
            renderStaleBanner();
          }
        });
        return;
      }
      if (event.target.closest("[data-s5-clear]")) {
        resetStage5Filters();
        const box = $("#cmsSearch");
        if (box) box.value = "";
        renderRecords();
        return;
      }
      const emptyAdd = event.target.closest("[data-cms-empty-add]");
      const emptyResource = event.target.closest("[data-cms-empty-resource]");
      if (emptyAdd) { if (!blockedWhileSaving() && confirmLeaveIfDirty()) openEditor(); return; }
      if (emptyResource) {
        if (!blockedWhileSaving() && confirmLeaveIfDirty()) switchResource(emptyResource.dataset.cmsEmptyResource);
        return;
      }
      if (edit) { if (!blockedWhileSaving() && confirmLeaveIfDirty()) openEditor(activeRecords()[Number(edit.dataset.cmsEdit)]); }
      if (archive) { if (!blockedWhileSaving() && confirmLeaveIfDirty()) archiveRecord(Number(archive.dataset.cmsArchive)); }
      if (publish) {
        // R-18: Stage 8's publish dialog already explained that publish
        // uses the saved draft and unsaved edits stay in the editor, so
        // the generic leave-guard must not ask again or discard them.
        const keepUnsaved = Boolean(window.__pvPublishKeepUnsaved);
        window.__pvPublishKeepUnsaved = false;
        if (!blockedWhileSaving() && (keepUnsaved || confirmLeaveIfDirty())) {
          publishVersion(Number(publish.dataset.cmsPublish));
        }
      }
      if (nextVersion) { if (!blockedWhileSaving() && confirmLeaveIfDirty()) createNextVersion(Number(nextVersion.dataset.cmsNextVersion)); }
    });
    $("#cmsAddRecord").addEventListener("click", () => { if (!blockedWhileSaving() && confirmLeaveIfDirty()) openEditor(); });
    // R-18 publish warning banner: Retry refresh is GET-only; Dismiss
    // only exists on the verified (non-blocking) warning.
    $("#cmsPanel")?.addEventListener("click", event => {
      if (event.target.closest("[data-cms-publish-retry]")) { retryPublishRefresh(); return; }
      if (event.target.closest("[data-cms-publish-dismiss]")) {
        publishWarning = null;
        renderPublishBanner();
      }
    });
    $("#cmsEditor").addEventListener("click", event => {
      const create = event.target.closest("[data-cms-relation-create]");
      if (!create) {
        // Builder add/remove/move buttons sync the raw JSON before this
        // bubbled handler runs, so dirty state can be recomputed here.
        if (event.target.closest(".cms-form-builder button")) refreshDirty();
        return;
      }
      event.preventDefault();
      if (blockedWhileSaving()) return;
      const target = create.dataset.cmsRelationCreate;
      if (!definitions.some(def => def.id === target)) return;
      captureRelatedDrafts();
      if (draftsForCurrentParent().length) {
        showRelatedGuard("Unsaved related draft — save it, discard it, or keep editing first.");
        return;
      }
      const uploadNote = pendingForCurrentEditor().length
        ? " An upload is still in progress and its result will not be applied." : "";
      if (!window.confirm("Leave this unsaved record and create a new " + byId(target).noun + " first? Unsaved changes here will be lost." + uploadNote)) return;
      switchResource(target);
      setNotice(target === "tos_versions"
        ? "Create and save the draft Terms version first, then return to add its sections."
        : "Create and save the " + byId(target).noun + " first, then come back to finish this record.", "info");
    });
    // Auto-suggest ID/slug/section_key for new records until manually edited;
    // any editor input also recomputes dirty state (builders sync raw first).
    const noteManualUploadFieldEdit = node => {
      if (!node || node.closest("[data-related-form]")) return;
      const field = node.dataset.cmsField;
      const entry = pendingUploads.get(editorSession + "|main|" + field);
      if (entry && entry.count > 0) {
        // Newest intent wins: a manual URL / media pick supersedes the
        // in-flight upload, whose result will be ignored on arrival.
        entry.latestToken = ++uploadSeq;
        entry.manual = true;
        const status = $(`[data-upload-status="${field}"]`, $("#cmsEditorFields"));
        if (status) {
          status.dataset.uploadState = "uploading";
          status.textContent = "Upload in progress — your manual URL will be kept and the upload result ignored. Save is disabled until it finishes.";
        }
      } else if (uploadedUnsaved.has(editorSession + "|" + field)
        && uploadedUnsaved.get(editorSession + "|" + field) !== node.value) {
        uploadedUnsaved.delete(editorSession + "|" + field);
        const status = $(`[data-upload-status="${field}"]`, $("#cmsEditorFields"));
        if (status) {
          status.dataset.uploadState = "idle";
          status.textContent = "URL edited manually — not saved yet.";
        }
      }
    };
    $("#cmsEditor").addEventListener("input", event => {
      if (event.target.closest?.("#cmsRelated")) captureRelatedDrafts();
      const node = event.target.closest?.("[data-cms-field]");
      if (node) noteManualUploadFieldEdit(node);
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
      if (event.target.closest?.("#cmsRelated")) captureRelatedDrafts();
      refreshDirty();
    });
    $("#cmsRelated")?.addEventListener("click", relatedAction);
    const closeEditorAction = () => { if (!blockedWhileSaving() && confirmLeaveIfDirty()) closeEditor(); };
    // Console owns the single Cancel; guard both ids so removing one is safe.
    $("#cmsCancelEdit")?.addEventListener("click", closeEditorAction);
    $("#cmsCancelEditBottom")?.addEventListener("click", closeEditorAction);
    $("#cmsSaveRecord")?.addEventListener("click", saveEditor);
    const saveButton = $("#cmsSaveRecord");
    if (saveButton) saveButton.textContent = "Save " + activeDefinition().noun;
    $("#cmsRefresh").addEventListener("click", () => {
      if (blockedWhileSaving()) return;
      captureRelatedDrafts();
      const hadDraft = draftsForCurrentParent().length > 0;
      loadData({ keepList: true, preserveRelatedEditor: true }).then(ok => {
        if (ok && hadDraft) {
          setNotice("Refreshed — unsaved related draft kept, not saved. Save or discard it in the editor.", "info");
        }
      });
    });
    $("#cmsSearch").addEventListener("input", renderRecords);
    // R-08: one tracked upload path for the file picker and drag-drop
    // (Works MP3/cover, service thumbnail, producer avatar/banner).
    // Pending state is per editor session + record + field; a sequence
    // token makes the newest upload win; a result for a closed/switched
    // editor is never applied to another record. The previous asset is
    // never auto-deleted — it stays until the record itself is saved.
    async function handleCmsUpload(file, key, isAudio, category, scope) {
      if (cmsSaving) { blockedWhileSaving(); return; }
      const session = editorSession;
      const resource = state.resource;
      const identity = editorIdentity();
      const relatedFormEl = scope?.closest?.("[data-related-form]");
      const scopeId = relatedFormEl
        ? "related:" + relatedFormEl.dataset.relatedForm + ":"
          + (relatedForm ? String(relatedForm.keyValue) : "")
        : "main";
      const mapKey = session + "|" + scopeId + "|" + key;
      let entry = pendingUploads.get(mapKey);
      if (!entry) {
        entry = { session, resource, identity, field: key, scopeId, count: 0,
          latestToken: 0, appliedToken: 0, manual: false };
        pendingUploads.set(mapKey, entry);
      }
      const token = ++uploadSeq;
      entry.latestToken = token;
      entry.manual = false;
      entry.count += 1;
      const statusIn = () => {
        const root = scopeId === "main" ? $("#cmsEditorFields") : $("#cmsRelated");
        return root ? $(`[data-upload-status="${key}"]`, root) : null;
      };
      const setStatus = (stateName, text) => {
        const status = statusIn();
        if (status) { status.dataset.uploadState = stateName; status.textContent = text; }
      };
      setStatus("uploading", (isAudio ? "Uploading MP3 preview…" : "Uploading image…")
        + " Save is disabled until it finishes.");
      applyUploadSaveLock();
      refreshDirty();
      try {
        let url, oc;
        if (key === "avatar_url" && resource === "producers" && window.PVOC) {
          if (file.size > 10 * 1024 * 1024) throw new Error("Images must not exceed 10 MB.");
          oc = await window.PVOC.inspect(file);
        }
        if (isAudio) {
          if (typeof window.uploadAdminAudio !== "function") throw new Error("Audio upload is unavailable. Reload the admin dashboard.");
          url = await window.uploadAdminAudio(file, "works-preview");
        } else {
          if (typeof window.uploadAdminImage !== "function") throw new Error("Image upload is unavailable. Reload the admin dashboard.");
          url = await window.uploadAdminImage(file, category);
        }
        const stillCurrent = session === editorSession && resource === state.resource
          && document.body.classList.contains("cms-editor-open");
        if (!stillCurrent) {
          setNotice("An earlier upload finished but was not applied, because that editor was closed or switched.", "info");
          return;
        }
        if (token !== entry.latestToken) {
          // Superseded by a newer upload or a manual URL edit.
          if (entry.appliedToken) {
            setStatus("uploaded", "Uploaded — not saved yet. An earlier upload was ignored; the newest file is in the field. The previous file stays in place until you Save this record.");
          } else if (entry.manual) {
            setStatus("idle", "Upload finished and was ignored — your manual URL was kept. Not saved yet.");
          }
          return;
        }
        const root = scopeId === "main" ? $("#cmsEditorFields") : $("#cmsRelated");
        const field = root ? $(`[data-cms-field="${key}"]`, root) : null;
        if (field) field.value = url;
        if (field && oc) field.dispatchEvent(new CustomEvent("oc-upload", { detail: oc }));
        entry.appliedToken = token;
        if (scopeId === "main") uploadedUnsaved.set(session + "|" + key, url);
        setStatus("uploaded", entry.count > 1
          ? "Uploaded — not saved yet. An earlier upload is still finishing and will be ignored; Save stays disabled until it finishes."
          : "Uploaded — not saved yet. The previous file stays in place until you Save this record.");
      } catch (error) {
        const stillCurrent = session === editorSession && resource === state.resource
          && document.body.classList.contains("cms-editor-open");
        if (!stillCurrent) {
          setNotice("An earlier upload failed (" + error.message + ") and was not applied to this record.", "error");
        } else if (token === entry.latestToken) {
          // Failure: the previous URL is untouched.
          setStatus("error", "Upload failed — previous URL kept. " + error.message);
          setNotice(error.message, "error");
        } else if (entry.appliedToken) {
          setStatus("uploaded", "Uploaded — not saved yet. An earlier upload failed and was ignored; the newest file is in the field.");
        }
      } finally {
        entry.count -= 1;
        if (entry.count <= 0) pendingUploads.delete(mapKey);
        if (session === editorSession) {
          applyUploadSaveLock();
          refreshDirty();
        } else {
          syncCmsFlags();
        }
      }
    }
    $("#cmsEditor").addEventListener("change", event => {
      const input = event.target.closest("[data-cms-upload]");
      const file = input?.files?.[0];
      if (!file) return;
      const scope = input.closest("[data-related-form]") || $("#cmsEditorFields");
      const key = input.dataset.cmsUpload;
      const isAudio = input.dataset.uploadKind === "audio";
      const category = input.dataset.uploadCategory;
      input.value = ""; // picker stays usable for a newer upload (sequence wins)
      handleCmsUpload(file, key, isAudio, category, scope);
    });
    const dropTarget = event => event.target.closest("[data-works-dropzone], .cms-upload-field, .cms-works-url");
    // F-3: only file drags are intercepted. Dragging selected text/URL into
    // a URL input keeps the browser's native fill behaviour (no
    // preventDefault before the Files check; dragover exposes types, not
    // the file list, so check types first).
    const dragHasFiles = event => [...(event.dataTransfer?.types || [])].includes("Files")
      || (event.dataTransfer?.files?.length || 0) > 0;
    $("#cmsEditor").addEventListener("dragover", event => {
      const drop = dropTarget(event);
      if (!drop || !dragHasFiles(event)) return;
      event.preventDefault();
      if (!cmsSaving) drop.classList.add("is-dragover");
    });
    $("#cmsEditor").addEventListener("dragleave", event => {
      const drop = dropTarget(event);
      if (drop && !drop.contains(event.relatedTarget)) drop.classList.remove("is-dragover");
    });
    $("#cmsEditor").addEventListener("drop", event => {
      const drop = dropTarget(event);
      if (!drop || !dragHasFiles(event)) return;
      event.preventDefault();
      drop.classList.remove("is-dragover");
      if (cmsSaving) { blockedWhileSaving(); return; }
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      const isMp3 = /\.mp3$/i.test(file.name) || file.type === "audio/mpeg";
      const isImage = /^image\/(jpeg|png|webp|avif)$/i.test(file.type);
      if (drop.matches("[data-works-dropzone]")) {
        const scope = $("#cmsEditorFields");
        if (isMp3) handleCmsUpload(file, "audio_url", true, null, scope);
        else if (isImage) handleCmsUpload(file, "cover_image_url", false, "portfolio", scope);
        else setNotice("Drop an MP3 preview (max 15 MB) or a cover image (JPG, PNG, WebP or AVIF, max 10 MB).", "error");
        return;
      }
      const uploadInput = $("[data-cms-upload]", drop);
      const fieldInput = $("[data-cms-field]", drop);
      const key = uploadInput?.dataset.cmsUpload || fieldInput?.dataset.cmsField;
      if (!key) return;
      const wantsAudio = uploadInput?.dataset.uploadKind === "audio" || key === "audio_url";
      if (wantsAudio && !isMp3) { setNotice("Drop an MP3 preview (max 15 MB) here.", "error"); return; }
      if (!wantsAudio && !isImage) { setNotice("Drop a JPG, PNG, WebP or AVIF image (max 10 MB) here.", "error"); return; }
      const scope = drop.closest("[data-related-form]") || $("#cmsEditorFields");
      handleCmsUpload(file, key, wantsAudio,
        uploadInput?.dataset.uploadCategory || "portfolio", scope);
    });
  }

  function init() {
    const root = $("#cmsPanel");
    if (!root || root.dataset.initialized) return;
    root.dataset.initialized = "true";
    window.__pvCmsDirty = false;
    syncCmsFlags();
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