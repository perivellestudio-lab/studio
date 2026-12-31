import { createHash } from "node:crypto";
import { supabaseConfig, supabaseHeaders } from "./_admin.js";
import { trustedClientIp } from "./_client-ip.js";

/* Shared, persistent per-IP rate limit reusing the existing
   consume_commission_rate_limit RPC (no DB migration). The bucket
   name is mixed into the hashed key, so each endpoint gets its own
   counter and limits never collide with commission submissions.
   The raw IP is never stored.

   Returns { allowed, retryAfter, unavailable }.
   - allowed=false            -> caller answers 429 + Retry-After
   - unavailable=true         -> limiter itself failed; caller decides
                                 fail-open (public reads) or fail-closed
                                 (track) */
export async function consumeRateLimit(req, { bucket, limit, windowSeconds }) {
  const { url, key } = supabaseConfig();
  const secret = process.env.COMMISSION_RATE_LIMIT_SECRET || process.env.ADMIN_SESSION_SECRET;
  const clientIp = trustedClientIp(req);
  if (!url || !key || !secret || !clientIp) return { allowed: false, unavailable: true };
  const ipHash = createHash("sha256")
    .update(secret + ":" + bucket + ":" + clientIp)
    .digest("hex");
  try {
    const response = await fetch(url + "/rest/v1/rpc/consume_commission_rate_limit", {
      method: "POST",
      headers: supabaseHeaders(key, { "Content-Type": "application/json" }),
      body: JSON.stringify({ p_ip_hash: ipHash, p_limit: limit, p_window_seconds: windowSeconds })
    });
    if (!response.ok) {
      console.error("[rate-limit] check failed", { bucket, status: response.status });
      return { allowed: false, unavailable: true };
    }
    const rows = await response.json();
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row || typeof row.allowed !== "boolean") return { allowed: false, unavailable: true };
    return {
      allowed: row.allowed,
      retryAfter: Math.max(1, Number(row.retry_after) || windowSeconds),
      unavailable: false
    };
  } catch (error) {
    console.error("[rate-limit] request failed", { bucket, name: error?.name || "Error" });
    return { allowed: false, unavailable: true };
  }
}

export function sendTooMany(res, retryAfter) {
  res.setHeader("Retry-After", String(Math.max(1, Number(retryAfter) || 60)));
  res.setHeader("Cache-Control", "no-store");
  return res.status(429).json({ ok: false, message: "Too many requests. Please try again later." });
}
