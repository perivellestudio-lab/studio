// Trusted client IP behind Vercel's proxy.
//
// x-forwarded-for is a chain: entries the client itself sent come first
// (and are therefore spoofable), the entry appended by the trusted edge
// proxy is last. Only that last entry is trustworthy, so rate limiting
// must key on it — keying on the first entry lets an attacker rotate a
// fake IP per request and bypass the limit entirely.
export function trustedClientIp(req) {
  const headers = (req && req.headers) || {};
  const forwarded = Array.isArray(headers["x-forwarded-for"])
    ? headers["x-forwarded-for"].join(",")
    : String(headers["x-forwarded-for"] || "");
  const entries = forwarded.split(",").map(value => value.trim()).filter(Boolean);
  if (entries.length) return entries[entries.length - 1];
  const realIp = String(headers["x-real-ip"] || "").trim();
  if (realIp) return realIp;
  return String((req && req.socket && req.socket.remoteAddress) || "").trim();
}
