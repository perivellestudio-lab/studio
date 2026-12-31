import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const LEGACY_KEYS = ["service_prices", "studio_producers", "portfolio_categories", "featured_portfolio", "portfolio_videos"];

test("unknown keys and nested private fields dropped", async () => {
  const s = await run([row("content_drafts", { x: 1 }), row("toString", {}),
    row("site_identity", { brand_name: "P", internal_token: "secret" }),
    row("studio_links", { discord: "https://d", portfolio: "https://x", custom_links: [{ label: "A", url: "https://a", cost: 9 }] })]);
  assert.deepEqual(Object.keys(s).sort(), ["site_identity", "studio_links"]);
  assert.equal(s.site_identity.internal_token, undefined);
  assert.equal(s.studio_links.portfolio, undefined);
  assert.equal(s.studio_links.custom_links[0].cost, undefined);
});
test("legacy settings rows are never public and never queried", async () => {
  const s = await run([
    row("service_prices", [{ name: "Custom BGM Loop", price: "$ 160" }]),
    row("studio_producers", [{ id: "bybi", name: "bybi", bio: "stale", active: true }]),
    row("portfolio_categories", [{ id: "bgm", name: "BGM" }]),
    row("featured_portfolio", [{ id: "a", title: "Collab", audio_url: "https://cdn.example/a.mp3" }]),
    row("portfolio_videos", [{ id: "bgm", name: "BGM", videos: ["https://v1"] }]),
    row("commission_status", { status: "Open", batch: "December", slots: 2 })]);
  for (const key of LEGACY_KEYS) {
    assert.equal(s[key], undefined, key + " must not be public");
    assert.doesNotMatch(globalThis.__lastUrl, new RegExp(key), key + " must not be queried");
  }
  assert.deepEqual(s.commission_status, { status: "Open", batch: "December", slots: 2 });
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
  const s = await run([null, {}, row("freebies", "nope"), row("audio_player", "nope"),
    row("studio_links", [null, 7]), row("commission_status", "nope")]);
  assert.deepEqual(s, {});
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

test("robots.txt names no admin or api path, sitemap is production domain only", () => {
  const robots = readFileSync(new URL("../robots.txt", import.meta.url), "utf8");
  assert.doesNotMatch(robots, /ngademin|studio-console|\/api\//);
  assert.match(robots, /^Sitemap: https:\/\/www\.perivellestudio\.com\/sitemap\.xml$/m);
  const sitemap = readFileSync(new URL("../sitemap.xml", import.meta.url), "utf8");
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.deepEqual(locs, ["https://www.perivellestudio.com/"]);
  assert.doesNotMatch(sitemap, /vercel\.app/);
});
