import { getCmsResourceNames, readCmsResource } from "./_cms.js";
import { consumeRateLimit, sendTooMany } from "./_rate-limit.js";

function send(res, status, body) {
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { ok: false, message: "Method not allowed." });
  }

  const unknownParams = Object.keys(req.query || {}).filter(name => name !== "resource");
  if (unknownParams.length) {
    return send(res, 400, { ok: false, message: "Unknown query parameter." });
  }

  const resource = String(req.query?.resource || "all");
  const available = getCmsResourceNames("public");
  if (resource !== "all" && !available.includes(resource)) {
    return send(res, 400, { ok: false, message: "Unknown public CMS resource." });
  }

  /* resource=all fans out to many Supabase queries; cap cache-miss
     floods per IP. CDN hits never reach here. Fail-open like
     site-config so public content survives a limiter outage. */
  const limit = await consumeRateLimit(req, { bucket: "public-cms", limit: 120, windowSeconds: 300 });
  if (!limit.allowed && !limit.unavailable) return sendTooMany(res, limit.retryAfter);

  try {
    const names = resource === "all" ? available : [resource];
    const entries = await Promise.all(names.map(async name => [name, await readCmsResource(name, "public")]));
    const data = Object.fromEntries(entries);
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
    res.setHeader("Vary", "Accept-Encoding");
    return send(res, 200, { ok: true, data });
  } catch (error) {
    console.error("[public-cms] Published CMS data read failed", { resource: error.resource || resource, status: error.status || 500 });
    return send(res, error.status || 502, {
      ok: false,
      message: error.status === 503
        ? error.message
        : "Published CMS data is not ready. Confirm that the Phase 1 Supabase migration has been applied."
    });
  }
}
