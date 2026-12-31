import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { trustedClientIp } from "../api/_client-ip.js";
import publicCms from "../api/public-cms.js";
import adminAuth from "../api/admin-auth.js";
import adminCms from "../api/admin-cms.js";
import adminData from "../api/admin-data.js";
import adminUpload from "../api/admin-upload.js";
import commission from "../api/commission.js";

function mockRes() {
  return {
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; }
  };
}

/* --- trusted client IP (last x-forwarded-for entry wins) --- */

test("XFF: last entry is trusted, spoofed earlier entries ignored", () => {
  const req = { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8, 203.0.113.9" } };
  assert.equal(trustedClientIp(req), "203.0.113.9");
});

test("XFF: single entry, stray spaces and empty entries", () => {
  assert.equal(trustedClientIp({ headers: { "x-forwarded-for": " 203.0.113.9 " } }), "203.0.113.9");
  assert.equal(trustedClientIp({ headers: { "x-forwarded-for": "1.2.3.4,, 203.0.113.9 ," } }), "203.0.113.9");
  assert.equal(trustedClientIp({ headers: { "x-forwarded-for": ["1.2.3.4", "203.0.113.9"] } }), "203.0.113.9");
});

test("IP fallback order: x-real-ip, then socket, then empty", () => {
  assert.equal(
    trustedClientIp({ headers: { "x-real-ip": "198.51.100.7" }, socket: { remoteAddress: "10.0.0.1" } }),
    "198.51.100.7"
  );
  assert.equal(
    trustedClientIp({ headers: { "x-forwarded-for": " , " }, socket: { remoteAddress: "10.0.0.1" } }),
    "10.0.0.1"
  );
  assert.equal(trustedClientIp({ headers: {} }), "");
  assert.equal(trustedClientIp({}), "");
});

/* --- dead endpoint removed --- */

test("api/admin-commission.js is gone", () => {
  assert.equal(existsSync(new URL("../api/admin-commission.js", import.meta.url)), false);
});

/* --- public-cms query allowlist --- */

test("public-cms rejects any query param other than resource", async () => {
  for (const query of [
    { resource: "all", debug: "1" },
    { select: "*" },
    { resource: "all", resource2: "x", limit: "1" }
  ]) {
    const res = mockRes();
    await publicCms({ method: "GET", headers: {}, query }, res);
    assert.equal(res.code, 400, JSON.stringify(query));
    assert.equal(res.body.ok, false);
  }
});

test("public-cms still rejects unknown resource, allows resource-only shape", async () => {
  const res = mockRes();
  await publicCms({ method: "GET", headers: {}, query: { resource: "nope" } }, res);
  assert.equal(res.code, 400);
  const res2 = mockRes();
  await publicCms({ method: "POST", headers: {}, query: { resource: "all" } }, res2);
  assert.equal(res2.code, 405);
});

/* --- vercel.json security headers --- */

test("vercel.json: valid JSON, safe headers on all routes, no duplicates", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  // Existing routing untouched.
  assert.deepEqual(config.rewrites, [{ source: "/ngademin", destination: "/studio-console-7f3c9a.html" }]);
  assert.equal(config.redirects.length, 2);

  assert.ok(Array.isArray(config.headers) && config.headers.length >= 1);
  const seenSources = new Set();
  const all = {};
  for (const block of config.headers) {
    assert.ok(!seenSources.has(block.source), "duplicate header source " + block.source);
    seenSources.add(block.source);
    const keys = block.headers.map(h => h.key.toLowerCase());
    assert.equal(new Set(keys).size, keys.length, "duplicate header key in " + block.source);
    for (const h of block.headers) all[h.key] = h.value;
  }
  // One catch-all block covers /ngademin too.
  assert.ok(seenSources.has("/(.*)"));
  assert.equal(all["X-Content-Type-Options"], "nosniff");
  assert.equal(all["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.equal(all["X-Frame-Options"], "DENY");
  for (const feature of ["camera=()", "microphone=()", "geolocation=()", "payment=()"]) {
    assert.ok(all["Permissions-Policy"].includes(feature), feature);
  }
  // Deliberately minimal CSP: framing/base/object only, nothing that
  // breaks inline scripts, fonts, the player, or our own iframes.
  assert.equal(
    all["Content-Security-Policy"],
    "frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
  );
});

/* --- Cache-Control no-store on sensitive admin responses --- */

test("admin handlers set no-store before any auth/method rejection", async () => {
  const cases = [
    [adminAuth, { method: "GET", headers: {} }],
    [adminCms, { method: "GET", headers: {}, query: {} }],
    [adminData, { method: "GET", headers: {}, url: "/api/admin-data" }],
    [adminUpload, { method: "GET", headers: {} }]
  ];
  for (const [handler, req] of cases) {
    const res = mockRes();
    await handler(req, res);
    assert.match(String(res.headers["Cache-Control"] || ""), /no-store/);
  }
});

/* --- Turnstile two-mode behaviour on the commission form --- */

test("Turnstile widget only appears when interaction is required", () => {
  const shell = readFileSync(new URL("../assets/js/alt4-shell.js", import.meta.url), "utf8");
  assert.match(shell, /appearance:\s*"interaction-only"/);
});

const commissionReq = body => ({
  method: "POST",
  headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.9" },
  body: { termsAccepted: "yes", ...body }
});

test("Turnstile: secret set + no token -> 400, no outbound fetch", async () => {
  process.env.TURNSTILE_SECRET_KEY = "test-secret";
  let fetched = false;
  globalThis.fetch = async () => { fetched = true; throw new Error("must not fetch"); };
  const res = mockRes();
  await commission(commissionReq({ name: "A" }), res);
  assert.equal(res.code, 400);
  assert.equal(fetched, false);
});

test("Turnstile: secret set + token rejected by siteverify -> 400", async () => {
  process.env.TURNSTILE_SECRET_KEY = "test-secret";
  let seenUrl = "", seenBody = "";
  globalThis.fetch = async (url, options) => {
    seenUrl = String(url);
    seenBody = String(options.body);
    return { ok: true, json: async () => ({ success: false, "error-codes": ["invalid-input-response"] }) };
  };
  const res = mockRes();
  await commission(commissionReq({ name: "A", "cf-turnstile-response": "bad-token" }), res);
  assert.equal(res.code, 400);
  assert.equal(seenUrl, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  const params = new URLSearchParams(seenBody);
  assert.equal(params.get("response"), "bad-token");
  assert.equal(params.get("remoteip"), "203.0.113.9");
  assert.ok(params.get("secret"));
});

test("Turnstile: secret set + valid token passes verification stage", async () => {
  process.env.TURNSTILE_SECRET_KEY = "test-secret";
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ success: true }) });
  const res = mockRes();
  await commission(commissionReq({ name: "A", "cf-turnstile-response": "good-token" }), res);
  // Verification passed; next stage (Supabase config) is what stops it.
  assert.equal(res.code, 503);
  assert.match(res.body.message, /not configured/);
});

test("Turnstile: secret unset -> skipped, form path continues (no fail-closed)", async () => {
  delete process.env.TURNSTILE_SECRET_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  let fetched = false;
  globalThis.fetch = async () => { fetched = true; throw new Error("must not fetch"); };
  const res = mockRes();
  await commission(commissionReq({ name: "A" }), res);
  assert.equal(fetched, false);
  // Reached the Supabase-config stage instead of a Turnstile rejection.
  assert.equal(res.code, 503);
  assert.match(res.body.message, /not configured/);
});

test("commission requires Terms agreement server-side", async () => { const res=mockRes(); await commission({method:"POST",headers:{},body:{name:"A"}},res); assert.equal(res.code,400); assert.match(res.body.message,/Terms/); });

test("terms checkbox is fixed 18px, not stretched by generic form input styles", () => {
  const css = readFileSync(new URL("../assets/css/alt4.css", import.meta.url), "utf8");
  assert.match(css, /\.drawer \.terms-check\{display:flex;gap:9px;align-items:center;/);
  assert.match(css, /\.drawer \.terms-check input\{width:18px;height:18px;min-height:18px;flex:0 0 auto;margin:0;padding:0;accent-color:var\(--pink\);cursor:pointer\}/);
});

test("legal pages separated: terms, privacy, licensing routes and links", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8"), shell = readFileSync(new URL("../assets/js/alt4-shell.js", import.meta.url), "utf8");
  for (const page of ["terms","privacy","license"]) assert.match(html, new RegExp(`data-page="${page}"`));
  assert.match(shell, /terms: \["terms", "terms"\], tos: \["terms", "terms"\]/);
  assert.match(shell, /privacy: \["privacy", "privacy"\]/);
  assert.match(html, /href="#terms"[^>]*>Terms of Service<\/a>\s*<a href="#privacy"[^>]*>Privacy<\/a>\s*<a href="#license"[^>]*>Licensing<\/a>/);
  assert.match(html, /href="#terms"[^>]*data-content="commission_terms_link"/);
  assert.match(html, /href="#license"[^>]*data-content="commission_licensing_link"/);
  assert.doesNotMatch(html, /Privacy &amp; Licensing/);
  assert.match(html, /Payment is discussed after you chat with us on Discord, and the payment method is agreed there/);
  assert.match(html, /We do not use AI to create commission music\. Our production may use samples, loops, and sound libraries\./);
  assert.doesNotMatch(html, /OWNER REVIEW: confirm whether AI tools/);
  assert.doesNotMatch(html, /OWNER REVIEW|DRAFT FOR OWNER REVIEW/);
  assert.equal((html.match(/Effective date: 31 December 2026/g) || []).length, 2);
  assert.match(html, /We use website analytics to understand how visitors use the site/);
  assert.doesNotMatch(html, /Vercel Web Analytics|Speed Insights/);
  assert.match(html, /until they are deleted\. You may ask us to delete your information/);
});
