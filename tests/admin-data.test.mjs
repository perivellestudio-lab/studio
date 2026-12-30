import test from "node:test";
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ADMIN_SESSION_SECRET = "test-secret";
const { default: handler } = await import("../api/admin-data.js");
const { makeSession } = await import("../api/_admin.js");

let calls = [];
let route = () => ({ ok: true, status: 200, json: async () => [] });
globalThis.fetch = async (url, options = {}) => {
  calls.push({ url, options });
  return route(url, options);
};
async function run(method, body, url) {
  calls = [];
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({
    method, body, url: url || "/api/admin-data",
    headers: { cookie: "pv_admin_session=" + makeSession(), origin: "https://example.com", host: "example.com" }
  }, res);
  return res;
}
const rpcError = (status, code, message) => () =>
  ({ ok: false, status, json: async () => ({ code, message }) });

test("dashboard GET is lazy: orders + settings only, no Website Content tables", async () => {
  route = url => {
    if (url.includes("content_drafts") || url.includes("content_versions")) {
      throw new Error("dashboard load must not read Website Content tables");
    }
    return { ok: true, status: 200, json: async () =>
      url.includes("studio_settings") ? [{ setting_key: "content_home", setting_value: {} }] : [] };
  };
  const res = await run("GET");
  assert.equal(res.code, 200);
  assert.deepEqual(res.body.settings, { content_home: {} });
  assert.equal(res.body.contentDrafts, undefined);
  assert.equal(res.body.contentVersions, undefined);
});

test("website-content resource returns settings + drafts, no versions/orders", async () => {
  route = url => ({ ok: true, status: 200, json: async () =>
    url.includes("content_drafts") ? [{ page_key: "home", content: {}, base_version: 0, draft_version: 1, updated_at: "t" }]
    : url.includes("studio_settings") ? [{ setting_key: "content_home", setting_value: {} }]
    : [] });
  const res = await run("GET", null, "/api/admin-data?resource=website-content");
  assert.equal(res.code, 200);
  assert.equal(res.body.contentDrafts[0].draft_version, 1);
  assert.equal(res.body.contentVersions, undefined);
  assert.equal(res.body.orders, undefined);
  const urls = calls.map(c => c.url).join("\n");
  assert.match(urls, /content_drafts\?select=page_key,content,base_version,draft_version,updated_at/);
  assert.doesNotMatch(urls, /content_versions|commission_requests/);
});

test("content-versions resource is per page and validates the page", async () => {
  route = url => ({ ok: true, status: 200, json: async () =>
    [{ page_key: "home", version_number: 2, content: {}, published_by: "admin", published_at: "t" }] });
  let res = await run("GET", null, "/api/admin-data?resource=content-versions&page=home");
  assert.equal(res.code, 200);
  assert.equal(res.body.contentVersions[0].version_number, 2);
  assert.match(calls[0].url, /content_versions\?select=page_key,version_number,content,published_by,published_at&page_key=eq\.home&order=version_number\.desc&limit=20/);

  route = () => { throw new Error("fetch must not run"); };
  res = await run("GET", null, "/api/admin-data?resource=content-versions&page=bogus");
  assert.equal(res.code, 400);
  assert.equal(calls.length, 0);
  res = await run("GET", null, "/api/admin-data?resource=bogus");
  assert.equal(res.code, 400);
});

test("drafts failure is isolated: editor resource 502, dashboard still loads", async () => {
  route = url => url.includes("content_drafts")
    ? { ok: false, status: 500, json: async () => ({}) }
    : { ok: true, status: 200, json: async () => [] };
  let res = await run("GET", null, "/api/admin-data?resource=website-content");
  assert.equal(res.code, 502);
  assert.match(res.body.message, /rest of the dashboard is unaffected/);
  res = await run("GET");
  assert.equal(res.code, 200);
});

test("content-save-draft validates via registry and calls RPC with p_ args", async () => {
  route = () => ({ ok: true, status: 200, json: async () => 3 });
  const res = await run("PATCH", { kind: "content-save-draft", page: "home",
    content: { hero_tagline: "  Hi ", cta_button: "" }, expectedDraftVersion: 2 });
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { ok: true, page: "home", draftVersion: 3 });
  assert.match(calls[0].url, /\/rest\/v1\/rpc\/save_content_draft$/);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    p_page_key: "home", p_content: { hero_tagline: "Hi" },
    p_expected_draft_version: 2, p_actor: "admin" });
});

test("publish and restore RPC shapes", async () => {
  route = () => ({ ok: true, status: 200, json: async () => 5 });
  let res = await run("PATCH", { kind: "content-publish", page: "works",
    expectedDraftVersion: 4, expectedBaseVersion: 4 });
  assert.deepEqual(res.body, { ok: true, page: "works", versionNumber: 5 });
  assert.match(calls[0].url, /rpc\/publish_content_page$/);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    p_page_key: "works", p_expected_draft_version: 4, p_expected_base_version: 4, p_actor: "admin" });

  route = () => ({ ok: true, status: 200, json: async () => 6 });
  res = await run("PATCH", { kind: "content-restore", page: "works",
    versionNumber: 2, expectedDraftVersion: 5 });
  assert.deepEqual(res.body, { ok: true, page: "works", draftVersion: 6 });
  assert.match(calls[0].url, /rpc\/restore_content_version$/);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    p_page_key: "works", p_version_number: 2, p_expected_draft_version: 5, p_actor: "admin" });
});

test("invalid content requests rejected before any RPC", async () => {
  route = () => { throw new Error("fetch must not run"); };
  for (const body of [
    { kind: "content-save-draft", page: "bogus", content: {}, expectedDraftVersion: 0 },
    { kind: "content-save-draft", page: "home", content: { nope: "x" }, expectedDraftVersion: 0 },
    { kind: "content-save-draft", page: "faq", content: { faq_count_template: "questions" }, expectedDraftVersion: 0 },
    { kind: "content-save-draft", page: "faq", content: { faq_count_template: "{count} {bogus}" }, expectedDraftVersion: 0 },
    { kind: "content-save-draft", page: "home", content: {}, expectedDraftVersion: -1 },
    { kind: "content-save-draft", page: "home", content: {}, expectedDraftVersion: 1.5 },
    { kind: "content-save-draft", page: "home", content: {}, expectedDraftVersion: "1" },
    { kind: "content-publish", page: "home", expectedDraftVersion: 0, expectedBaseVersion: 0 },
    { kind: "content-publish", page: "home", expectedDraftVersion: 1 },
    { kind: "content-restore", page: "home", versionNumber: 0, expectedDraftVersion: 0 }
  ]) {
    const res = await run("PATCH", body);
    assert.equal(res.code, 400, JSON.stringify(body));
    assert.equal(calls.length, 0);
  }
});

test("RPC errors map: conflict 409, version not found 404, invalid 400", async () => {
  route = rpcError(409, "40001", "draft conflict");
  let res = await run("PATCH", { kind: "content-save-draft", page: "home", content: {}, expectedDraftVersion: 1 });
  assert.equal(res.code, 409);

  route = rpcError(404, "P0002", "version not found");
  res = await run("PATCH", { kind: "content-restore", page: "home", versionNumber: 9, expectedDraftVersion: 1 });
  assert.equal(res.code, 404);

  route = rpcError(400, "22023", "invalid publish input");
  res = await run("PATCH", { kind: "content-publish", page: "home", expectedDraftVersion: 1, expectedBaseVersion: 0 });
  assert.equal(res.code, 400);

  route = rpcError(500, "XX000", "boom");
  res = await run("PATCH", { kind: "content-publish", page: "home", expectedDraftVersion: 1, expectedBaseVersion: 0 });
  assert.equal(res.code, 502);
});

test("legacy site_identity writes rejected 409 Website Content, no DB write", async () => {
  route = () => { throw new Error("fetch must not run"); };
  const res = await run("PATCH", { kind: "setting", key: "site_identity", value: { brand_name: "X" } });
  assert.equal(res.code, 409);
  assert.match(res.body.message, /Website Content/);
  assert.equal(calls.length, 0);
});

test("content-save-draft preserves explicit reset (null) through the RPC", async () => {
  route = () => ({ ok: true, status: 200, json: async () => 4 });
  const res = await run("PATCH", { kind: "content-save-draft", page: "studio",
    content: { lede_studio: null, heading_studio: "Small team." }, expectedDraftVersion: 3 });
  assert.equal(res.code, 200);
  assert.deepEqual(JSON.parse(calls[0].options.body).p_content,
    { lede_studio: null, heading_studio: "Small team." });
});
