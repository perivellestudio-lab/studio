import { supabaseConfig, supabaseHeaders } from "./_admin.js";
import { consumeRateLimit, sendTooMany } from "./_rate-limit.js";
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

/* Legacy studio_settings rows (service_prices, studio_producers,
   portfolio_categories, featured_portfolio, portfolio_videos) are
   deliberately NOT public: they hold stale pre-CMS data. Works,
   producers, categories and prices come from the relational CMS
   via /api/public-cms, projected client-side by public-cms.js. */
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
  audio_player: v => (isObject(v) && typeof v.enabled === "boolean" ? { enabled: v.enabled } : undefined)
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
  /* No query parameters are defined: rejecting unknown ones stops
     cache-busting (?x=random) from turning every request into a
     fresh Supabase read, same as public-cms. */
  if (Object.keys(req.query || {}).length) {
    return res.status(400).json({ ok: false, message: "Unknown query parameter." });
  }
  /* CDN cache hits never reach this function, so this only caps
     cache-miss floods per IP. Fail-open: public content stays up
     if the limiter itself is down; the CDN cache still protects. */
  const limit = await consumeRateLimit(req, { bucket: "site-config", limit: 120, windowSeconds: 300 });
  if (!limit.allowed && !limit.unavailable) return sendTooMany(res, limit.retryAfter);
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
