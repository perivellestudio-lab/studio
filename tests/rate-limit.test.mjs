import test from "node:test";
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ADMIN_SESSION_SECRET = "test-secret";
const siteConfig = (await import("../api/site-config.js")).default;
const publicCms = (await import("../api/public-cms.js")).default;
const track = (await import("../api/track-commission.js")).default;

function mockRes() {
  return { headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
const req = (query = {}) => ({ method: "GET", headers: { "x-forwarded-for": "203.0.113.9" }, query });

function stubFetch({ allowed = true, rpcOk = true } = {}) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), body: opts.body ? JSON.parse(opts.body) : null });
    if (String(url).includes("consume_commission_rate_limit")) {
      return { ok: rpcOk, status: rpcOk ? 200 : 500,
        json: async () => [{ allowed, retry_after: 42 }] };
    }
    return { ok: true, status: 200, json: async () => [] };
  };
  return calls;
}

test("site-config rejects any query parameter (cache-busting)", async () => {
  const calls = stubFetch();
  for (const query of [{ x: "1" }, { resource: "all" }, { "": "y" }]) {
    const res = mockRes();
    await siteConfig(req(query), res);
    assert.equal(res.code, 400, JSON.stringify(query));
  }
  assert.equal(calls.length, 0, "rejected before any DB/RPC call");
});

test("site-config allowed: 200, cache header unchanged, bucket namespaced", async () => {
  const calls = stubFetch();
  const res = mockRes();
  await siteConfig(req(), res);
  assert.equal(res.code, 200);
  assert.equal(res.headers["Cache-Control"], "public, s-maxage=30, stale-while-revalidate=120");
  const rpc = calls.find(c => c.url.includes("consume_commission_rate_limit"));
  assert.equal(rpc.body.p_limit, 120);
  assert.equal(rpc.body.p_window_seconds, 300);
  assert.match(rpc.body.p_ip_hash, /^[0-9a-f]{64}$/);
  assert.ok(!rpc.body.p_ip_hash.includes("203.0.113.9"), "raw IP never sent");
});

test("site-config over limit: 429 + Retry-After, no-store, no DB read", async () => {
  const calls = stubFetch({ allowed: false });
  const res = mockRes();
  await siteConfig(req(), res);
  assert.equal(res.code, 429);
  assert.equal(res.headers["Retry-After"], "42");
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.equal(calls.filter(c => c.url.includes("studio_settings")).length, 0);
});

test("site-config limiter down: fail-open, content still served", async () => {
  stubFetch({ rpcOk: false });
  const res = mockRes();
  await siteConfig(req(), res);
  assert.equal(res.code, 200);
});

test("public-cms over limit: 429 before fan-out", async () => {
  const calls = stubFetch({ allowed: false });
  const res = mockRes();
  await publicCms(req({ resource: "all" }), res);
  assert.equal(res.code, 429);
  assert.equal(res.headers["Retry-After"], "42");
  assert.equal(calls.length, 1, "only the limiter RPC was called");
});

test("track over limit: 429; limiter down: fail-closed 503", async () => {
  stubFetch({ allowed: false });
  let res = mockRes();
  await track(req({ id: "PV-20261231-ABC123" }), res);
  assert.equal(res.code, 429);
  assert.equal(res.headers["Retry-After"], "42");

  stubFetch({ rpcOk: false });
  res = mockRes();
  await track(req({ id: "PV-20261231-ABC123" }), res);
  assert.equal(res.code, 503);
});

test("buckets are independent per endpoint", async () => {
  const hashes = {};
  for (const [name, handler, query] of [
    ["site-config", siteConfig, {}],
    ["public-cms", publicCms, { resource: "all" }],
    ["track", track, { id: "PV-20261231-ABC123" }]
  ]) {
    const calls = stubFetch();
    await handler(req(query), mockRes());
    hashes[name] = calls.find(c => c.url.includes("consume_commission_rate_limit")).body.p_ip_hash;
  }
  assert.equal(new Set(Object.values(hashes)).size, 3);
});
