import test from "node:test";
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
const { default: handler } = await import("../api/site-config.js");
async function run(rows) {
  globalThis.fetch = async url => { globalThis.__lastUrl = url; return { ok: true, json: async () => rows }; };
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: "GET" }, res);
  return res.body.settings;
}
const row = (setting_key, setting_value) => ({ setting_key, setting_value });

test("unknown keys and nested private fields dropped", async () => {
  const s = await run([row("content_drafts", { x: 1 }), row("toString", {}),
    row("site_identity", { brand_name: "P", internal_token: "secret" }),
    row("studio_links", { discord: "https://d", portfolio: "https://x", custom_links: [{ label: "A", url: "https://a", cost: 9 }] })]);
  assert.deepEqual(Object.keys(s).sort(), ["site_identity", "studio_links"]);
  assert.equal(s.site_identity.internal_token, undefined);
  assert.equal(s.studio_links.portfolio, undefined);
  assert.equal(s.studio_links.custom_links[0].cost, undefined);
});
test("unpublished legacy hidden, flagless legacy kept", async () => {
  const s = await run([
    row("featured_portfolio", [{ id: "a", title: "A" }, { id: "b", title: "B", published: false }, { id: "c", title: "C", visibility: "draft" }]),
    row("portfolio_categories", [{ id: "x", name: "X" }, { id: "y", name: "Y", visible: false }]),
    row("studio_producers", [{ id: "p1", name: "One" }, { id: "p2", name: "Two", active: false }, { id: "p3", name: "Three", hidden: true }]),
    row("portfolio_videos", [{ id: "cat", name: "Cat", videos: ["https://v1", "https://v2"],
      video_works: [{ work_id: "w1", title: "One" }, { work_id: "w2", title: "Two", published: false }],
      audio_works: [{ work_id: "a1", title: "A1" }, { work_id: "a2", title: "A2", draft: true }] },
      { id: "gone", name: "Gone", status: "hidden", videos: [], video_works: [] }])]);
  assert.deepEqual(s.featured_portfolio.map(w => w.id), ["a"]);
  assert.deepEqual(s.portfolio_categories.map(c => c.id), ["x"]);
  assert.deepEqual(s.studio_producers.map(p => p.id), ["p1"]);
  assert.equal(s.portfolio_videos.length, 1);
  assert.deepEqual(s.portfolio_videos[0].audio_works.map(w => w.work_id), ["a1"]);
});
test("video mapping never shifts onto wrong work", async () => {
  const s = await run([row("portfolio_videos", [{ id: "cat", name: "Cat",
    videos: ["https://v1", 42, "https://v3"],
    video_works: [{ work_id: "w1", title: "One" }, { work_id: "w2", title: "Two" }, { work_id: "w3", title: "Three" }] }])]);
  assert.deepEqual(s.portfolio_videos[0].videos, ["https://v1", "", "https://v3"]);
  assert.deepEqual(s.portfolio_videos[0].video_works.map(w => w.title), ["One", "Two", "Three"]);
});
test("identity links availability freebies player published content kept", async () => {
  const s = await run([
    row("site_identity", { hero_tagline: "Hi", lede_studio: "Different styles." }),
    row("commission_status", { status: "Open", batch: "December", slots: 2, note: "internal" }),
    row("freebies", [{ id: "f1", title: "F", published: true, download_url: "https://d" }, { id: "f2", title: "G", published: false }]),
    row("audio_player", { enabled: true, tracks: [{ title: "legacy" }] }),
    row("site_identity_bad", "x"), row("freebies", "malformed")]);
  assert.equal(s.site_identity.hero_tagline, "Hi");
  assert.deepEqual(s.commission_status, { status: "Open", batch: "December", slots: 2 });
  assert.deepEqual(s.freebies.map(f => f.id), ["f1"]);
  assert.deepEqual(s.audio_player, { enabled: true });
});
test("malformed rows safe", async () => {
  const s = await run([null, {}, row("featured_portfolio", "nope"), row("portfolio_videos", [null, 7, { id: "c", videos: "x", video_works: "y" }])]);
  assert.deepEqual(s.featured_portfolio, undefined);
  assert.equal(s.portfolio_videos.length, 1);
});

test("conflicting visibility/status flags: either blocked state wins", async () => {
  const s = await run([row("featured_portfolio", [
    { id: "keep-legacy", title: "No flags" },
    { id: "keep-public", title: "Public", visibility: " Public ", status: " Published " },
    { id: "drop-a", title: "A", visibility: "public", status: "draft" },
    { id: "drop-b", title: "B", visibility: " PRIVATE ", status: "published" },
    { id: "drop-c", title: "C", visibility: "public", status: " Archived " },
    { id: "drop-d", title: "D", visibility: "Hidden", status: "live" },
    { id: "drop-e", title: "E", status: "UnPublished" }
  ])]);
  assert.deepEqual(s.featured_portfolio.map(w => w.id), ["keep-legacy", "keep-public"]);
});

test("published content_<page> sanitized via registry, drafts/unknown never", async () => {
  const s = await run([
    row("content_home", { hero_tagline: " Hi ", cta_button: "", unknown: "x",
      cta_mascot_url: "http://example.com/m.png", cta_kicker: "x".repeat(41) }),
    row("content_general", { brand_name: "P", brand_icon_url: "https://example.com/i.png" }),
    row("content_studio", { lede_studio: "Studio lede." }),
    row("content_navigation", { navigation_home: "Start", anything: "unknown field" }),
    row("content_drafts", { home: { hero_tagline: "draft secret" } }),
    row("content_versions", [{ page_key: "home" }]),
    row("content_works", "malformed")]);
  assert.deepEqual(s.content_home, { hero_tagline: "Hi" });
  assert.deepEqual(s.content_general, { brand_name: "P", brand_icon_url: "https://example.com/i.png" });
  assert.deepEqual(s.content_studio, { lede_studio: "Studio lede." });
  assert.deepEqual(s.content_navigation, { navigation_home: "Start" });
  assert.equal(s.content_drafts, undefined);
  assert.equal(s.content_versions, undefined);
  assert.equal(s.content_works, undefined);
  assert.match(globalThis.__lastUrl, /content_home/);
  assert.match(globalThis.__lastUrl, /content_license/);
  assert.match(globalThis.__lastUrl, /content_navigation/);
  assert.doesNotMatch(globalThis.__lastUrl, /content_drafts/);
});

test("published explicit reset (null) reaches the public renderer", async () => {
  const s = await run([
    row("site_identity", { lede_studio: "Legacy lede.", brand_name: "Legacy" }),
    row("content_studio", { lede_studio: null }),
    row("content_general", { brand_name: null, slogan: "New slogan" })]);
  assert.deepEqual(s.content_studio, { lede_studio: null });
  assert.deepEqual(s.content_general, { brand_name: null, slogan: "New slogan" });
  assert.equal(s.site_identity.lede_studio, "Legacy lede.");
});
