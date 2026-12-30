import { supabaseConfig, supabaseHeaders } from "./_admin.js";
import "../assets/js/content-registry.js";

const REGISTRY = globalThis.PV_CONTENT_REGISTRY;

/* Stage 2B-0: explicit public allowlist, deny by default.
   Only the setting keys and nested fields the public frontend
   actually consumes are sent. Unknown keys, draft/admin metadata
   and internal fields never leave this endpoint, whatever future
   rows are added to studio_settings (e.g. content drafts). */
const IDENTITY_FIELDS = [
  "brand_name", "slogan", "footer_tagline", "hero_tagline", "copyright_name",
  "gate_kick", "gate_sub", "cta_kicker", "cta_sub", "cta_button",
  "cta_heading", "cta_heading_em",
  "brand_icon_url", "logo_mark_url", "gate_icon_url", "cta_mascot_url",
  "favicon_url", "apple_touch_url"
];
for (const name of ["selected", "services_glance", "faq_preview", "works", "services", "studio", "commission", "track", "freebies", "faq", "license", "gate"]) {
  IDENTITY_FIELDS.push("heading_" + name, "heading_" + name + "_em");
}
for (const name of ["services_glance", "works", "services", "studio", "commission", "track", "freebies", "faq", "license"]) {
  IDENTITY_FIELDS.push("lede_" + name);
}

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = v => typeof v === "string";
const isTextOrNumber = v => typeof v === "string" || (typeof v === "number" && Number.isFinite(v));

function pick(source, fields, check = isText) {
  const out = {};
  if (!isObject(source)) return out;
  for (const field of fields) if (check(source[field])) out[field] = source[field];
  return out;
}
const pickList = (value, map) => (Array.isArray(value) ? value.filter(isObject).map(map) : undefined);
const textList = value => (Array.isArray(value) ? value.filter(isText) : undefined);
/* Explicit unpublished/hidden/draft legacy items never go public;
   items without any flag stay compatible (legacy data has none). */
function isPublicLegacy(item) {
  if (!isObject(item)) return false;
  if (item.published === false || item.visible === false || item.is_visible === false ||
      item.active === false || item.draft === true || item.hidden === true) return false;
  const blocked = ["draft", "hidden", "unpublished", "private", "archived"];
  return ![item.visibility, item.status].some(v => blocked.includes(String(v ?? "").trim().toLowerCase()));
}
function legacyWork(w, fields) {
  const out = pick(w, fields);
  const list = pickList(w.credits, c => pick(c, ["producer_id", "role"]));
  if (list) out.credits = list;
  if (isObject(w.metadata)) out.metadata = pick(w.metadata, ["duration", "duration_label"]);
  return out;
}

const SANITIZERS = {
  site_identity: v => (isObject(v) ? pick(v, IDENTITY_FIELDS) : undefined),
  commission_status: v => (isObject(v) ? pick(v, ["status", "batch", "slots"], isTextOrNumber) : undefined),
  studio_links: v => {
    if (!isObject(v)) return undefined;
    const out = pick(v, ["discord", "twitter", "vgen", "email"]);
    const custom = pickList(v.custom_links, item => pick(item, ["label", "url"]));
    if (custom) out.custom_links = custom.slice(0, 12);
    return out;
  },
  /* Published freebies only; unpublished items are dropped whole. */
  freebies: v => {
    const list = pickList(v, item => item.published === true
      ? { ...pick(item, ["id", "title", "artist", "category", "release_date", "description", "usage_note", "cover_url", "download_url", "preview_url"]), published: true }
      : null);
    return list && list.filter(Boolean);
  },
  /* Only the enabled flag is consumed; the legacy track list stays private. */
  audio_player: v => (isObject(v) && typeof v.enabled === "boolean" ? { enabled: v.enabled } : undefined),
  service_prices: v => pickList(v, item => pick(item, ["name", "price"], isTextOrNumber)),
  studio_producers: v => {
    const list = pickList(v, p => {
      if (!isPublicLegacy(p)) return null;
      const out = pick(p, ["id", "name", "role", "bio", "photo"]);
      if (textList(p.tags)) out.tags = textList(p.tags);
      if (typeof p.active === "boolean") out.active = p.active;
      return out;
    });
    return list && list.filter(Boolean);
  },
  portfolio_categories: v => {
    const list = pickList(v, c => (isPublicLegacy(c) ? pick(c, ["id", "name", "description"]) : null));
    return list && list.filter(Boolean);
  },
  featured_portfolio: v => {
    const list = pickList(v, w => (isPublicLegacy(w)
      ? legacyWork(w, ["id", "title", "description", "category", "image", "video_url", "audio_url", "creator", "duration"])
      : null));
    return list && list.filter(Boolean);
  },
  portfolio_videos: v => {
    const list = pickList(v, cat => {
      if (!isPublicLegacy(cat)) return null;
      const out = pick(cat, ["id", "name"]);
      /* videos[i] pairs with video_works[i] in the frontend, so filter
         both arrays together by index; an invalid URL becomes "" in
         place instead of shifting later videos onto the wrong work. */
      const rawVideos = Array.isArray(cat.videos) ? cat.videos : [];
      const rawWorks = Array.isArray(cat.video_works) ? cat.video_works : [];
      const videos = [], videoWorks = [];
      rawWorks.forEach((w, i) => {
        if (!isPublicLegacy(w)) return;
        videos.push(isText(rawVideos[i]) ? rawVideos[i] : "");
        videoWorks.push(legacyWork(w, ["work_id", "title", "description", "duration"]));
      });
      if (rawWorks.length) { out.videos = videos; out.video_works = videoWorks; }
      else if (textList(cat.videos)) out.videos = rawVideos.map(u => (isText(u) ? u : ""));
      const audioWorks = pickList(cat.audio_works, w => (isPublicLegacy(w)
        ? legacyWork(w, ["work_id", "title", "description", "audio_url", "cover_image_url", "duration"])
        : null));
      if (audioWorks) out.audio_works = audioWorks.filter(Boolean);
      return out;
    });
    return list && list.filter(Boolean);
  }
};
/* Stage 2B2: published Website Content only. The publish RPC writes
   studio_settings content_<page>; drafts/versions live in their own
   tables and are never read here. Each field is re-validated against
   the registry, so unknown fields, non-strings, over-max text and
   non-HTTPS images in a published row are dropped field by field
   instead of reaching the public site. A published null (explicit
   reset to the default) is kept as null so the renderer can tell it
   apart from a field that was never customized. */
for (const page of REGISTRY.pages) {
  SANITIZERS["content_" + page.key] = v => {
    if (!isObject(v)) return undefined;
    const out = {};
    for (const field of page.fields) {
      if (!(field.key in v)) continue;
      const checked = REGISTRY.validateContent(page.key, { [field.key]: v[field.key] });
      if (checked.ok && field.key in checked.value) out[field.key] = checked.value[field.key];
    }
    return out;
  };
}
const PUBLIC_KEYS = Object.keys(SANITIZERS);

export default async function handler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false }); }
  const { url, key } = supabaseConfig();
  if (!url || !key) return res.status(503).json({ ok: false, message: "Public site settings are temporarily unavailable." });
  try {
    const query = "studio_settings?select=setting_key,setting_value&setting_key=in.(" + PUBLIC_KEYS.join(",") + ")";
    const response = await fetch(url + "/rest/v1/" + query, { headers: supabaseHeaders(key) });
    if (!response.ok) { console.error("[site-config] Supabase read failed", { status: response.status }); return res.status(503).json({ ok: false, message: "Public site settings are temporarily unavailable." }); }
    const rows = await response.json(), settings = {};
    for (const row of Array.isArray(rows) ? rows : []) {
      const key = row && row.setting_key;
      if (!Object.hasOwn(SANITIZERS, key)) continue;
      const sanitize = SANITIZERS[key];
      const value = sanitize(row.setting_value);
      if (value !== undefined) settings[row.setting_key] = value;
    }
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
    return res.status(200).json({ ok: true, settings });
  } catch (error) { console.error("[site-config] Settings request failed", { name: error?.name || "Error" }); return res.status(503).json({ ok: false, message: "Public site settings are temporarily unavailable." }); }
}
