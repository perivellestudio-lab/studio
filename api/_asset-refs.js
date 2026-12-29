// Shared-asset reference protection (owner decision 2026-12-29).
// Record removal != physical deletion. A Storage object may only be
// physically deleted when NO saved record anywhere still references it.
// Fail closed: if any reference source cannot be read completely,
// retain every candidate file (orphan > loss).
import { supabaseHeaders } from "./_admin.js";

export const ASSET_BUCKETS = ["freebies", "audio-player", "studio-assets"];

// Every table that can hold a URL referencing a Storage object.
// Generic deep scan of all columns, so draft/archived/legacy rows and
// JSON fields (metadata, credits, schema, social_links) are covered.
export const REFERENCE_TABLES = [
  "studio_settings",
  "works",
  "services",
  "service_packages",
  "service_addons",
  "producer_profiles",
  "portfolio_categories",
  "work_producers",
  "tos_versions",
  "tos_sections",
  "commission_forms",
  "commission_form_versions",
  "commission_requests"
];

// Canonical identity: bucket + decoded object path. Query strings
// (?download=1), fragments and percent-encoding do not change identity.
// External URLs (other origin / non-https / non-public-object path)
// return null and are never deletion candidates.
export function canonicalAssetRef(rawUrl, projectUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const project = new URL(projectUrl);
    if (parsed.protocol !== "https:" || parsed.origin !== project.origin) return null;
    const prefixes = ["/storage/v1/object/public/","/storage/v1/object/sign/","/storage/v1/object/authenticated/","/storage/v1/render/image/public/","/storage/v1/render/image/sign/","/storage/v1/render/image/authenticated/"];
    const prefix = prefixes.find(x => parsed.pathname.startsWith(x));
    if (!prefix) return null;
    const rest = parsed.pathname.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash <= 0) return null;
    const bucket = decodeURIComponent(rest.slice(0, slash));
    if (!ASSET_BUCKETS.includes(bucket)) return null;
    const encoded = rest.slice(slash + 1);
    if (!encoded) return null;
    const rawSegments = encoded.split("/").flatMap(p => { const d = decodeURIComponent(p); return (d.startsWith("../") || d.includes("/../") || d.endsWith("/..")) ? d.split("/") : [d]; });
    if (rawSegments.some(p => !p || p.includes("/") || p.includes("\\") || p.includes("\0"))) return null;
    const segments = [];
    for (const seg of rawSegments) {
      if (seg === ".") continue;
      if (seg === "..") { if (!segments.length) return null; segments.pop(); continue; }
      segments.push(seg);
    }
    if (!segments.length) return null;
    const path = segments.join("/");
    return { bucket, path, key: bucket + "\n" + path };
  } catch { return null; }
}

export function collectAssetRefs(value, projectUrl, refs = new Set()) {
  if (typeof value === "string") {
    const ref = canonicalAssetRef(value, projectUrl);
    if (ref) refs.add(ref.key);
    // Legacy values may embed a URL inside longer text; scan tokens too.
    if (value.includes("/storage/v1/")) {
      for (const rawToken of value.split(/[\s"'<>()[\]{};]+/)) { const token=rawToken.replace(/^[`.,;:!?]+/,"").replace(/[.,;:!?`]+$/,"");
        const embedded = canonicalAssetRef(token, projectUrl);
        if (embedded) refs.add(embedded.key);
      }
    }
  } else if (Array.isArray(value)) {
    value.forEach(item => collectAssetRefs(item, projectUrl, refs));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach(item => collectAssetRefs(item, projectUrl, refs));
  }
  return refs;
}

// Fetch every reference source completely (paginated). Throws on any
// failure or truncation so callers retain files instead of deleting.
export async function fetchAllAssetRefs(url, key, fetchImpl = fetch) {
  const refs = new Set();
  for (const table of REFERENCE_TABLES) {
    let offset = 0, seen = 0, total = null;
    const pageSize = 1000;
    for (;;) {
      const response = await fetchImpl(
        url + "/rest/v1/" + table + "?select=*&limit=" + pageSize + "&offset=" + offset,
        { headers: supabaseHeaders(key, { Prefer: "count=exact" }) }
      );
      if (!response.ok) throw new Error("Reference lookup failed for " + table);
      const range = response.headers?.get?.("content-range") || "";
      const match = /^(\d+)-(\d+)\/(\d+)$/.exec(range);
      if (!match && !(range.endsWith("/0"))) throw new Error("Reference lookup count unverified for " + table);
      if (match && Number(match[1]) !== offset) throw new Error("Reference lookup page mismatch for " + table);
      const reportedTotal = match ? Number(match[3]) : 0;
      if (total === null) total = reportedTotal;
      else if (reportedTotal !== total) throw new Error("Reference lookup changed during scan for " + table);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("Reference lookup malformed for " + table);
      collectAssetRefs(rows, url, refs);
      seen += rows.length;
      if (seen >= total) break;
      if (!rows.length) throw new Error("Reference lookup incomplete for " + table);
      offset += rows.length;
      if (offset > 100000) throw new Error("Reference lookup too large for " + table);
    }
    if (seen !== total) throw new Error("Reference lookup incomplete for " + table);
  }
  return refs;
}

// Candidates are {bucket,path,key}. Returns only those not referenced.
// `extraRetained` lets a caller protect refs from the value it is
// about to save (post-save state) in addition to stored state.
export function filterUnreferenced(candidates, refs, extraRetained = new Set()) {
  return candidates.filter(c => !refs.has(c.key) && !extraRetained.has(c.key));
}
