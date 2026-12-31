import test from "node:test";
import assert from "node:assert/strict";
await import("../assets/js/content-registry.js");
const R = globalThis.PV_CONTENT_REGISTRY;

const EXPECTED = {
  general: ["brand_name", "slogan", "brand_icon_url", "logo_mark_url", "favicon_url", "apple_touch_url"],
  welcome: ["gate_kick", "heading_gate", "heading_gate_em", "gate_sub", "gate_icon_url"],
  home: ["hero_tagline", "heading_selected", "heading_selected_em", "heading_services_glance",
    "heading_services_glance_em", "lede_services_glance", "heading_faq_preview", "heading_faq_preview_em",
    "cta_kicker", "cta_heading", "cta_heading_em", "cta_sub", "cta_button", "cta_mascot_url"],
  studio: ["heading_studio", "heading_studio_em", "lede_studio"],
  footer: ["footer_tagline", "copyright_name"],
  works: ["heading_works", "heading_works_em", "lede_works"],
  services: ["heading_services", "heading_services_em", "lede_services"],
  commission: ["heading_commission", "heading_commission_em", "lede_commission"],
  track: ["heading_track", "heading_track_em", "lede_track"],
  freebies: ["heading_freebies", "heading_freebies_em", "lede_freebies"],
  faq: ["heading_faq", "heading_faq_em", "lede_faq"],
  license: ["heading_license", "heading_license_em", "lede_license"]
};

test("Stage 2B-3: 16 pages, legacy 51 retained, full text coverage", () => {
  assert.deepEqual(R.pageKeys, ["general","welcome","navigation","home","works","services","studio","commission","track","freebies","faq","license","footer","player","system","seo"]);
  const all = [];
  for (const page of R.pages) all.push(...page.fields.map(f => f.key));
  assert.equal(new Set(all).size, all.length, "field keys globally unique");
  assert.equal(all.length, 469, "effective deduplicated field count");
  for (const [pageKey, keys] of Object.entries(EXPECTED)) {
    const have = R.getPage(pageKey).fields.map(f => f.key);
    for (const k of keys) assert.ok(have.includes(k), pageKey + "." + k);
  }
  for (const key of ["navigation_home","faq_how_does_the_commission_process","seo_title","seo_description","player_audio_load_error","system_theme_to_light","track_status_completed_label","commission_success_status"])
    assert.ok(R.findField(key), key);
});

test("labels, defaults, max, where, types carried over exactly", () => {
  const brand = R.getField("general", "brand_name");
  assert.deepEqual(
    { label: brand.label, type: brand.type, max: brand.max, def: brand.default, where: brand.where },
    { label: "Brand name", type: "text", max: 40, def: "PERIVELLE", where: "Navbar, footer and welcome gate" });
  assert.equal(R.getField("home", "hero_tagline").type, "textarea");
  assert.equal(R.getField("home", "hero_tagline").default,
    "Custom music and sound design for VTubers and creators.");
  assert.equal(R.getField("commission", "lede_commission").max, 300);
  assert.equal(R.getField("services", "heading_services_em").default, "We'll make it yours.");
  assert.equal(R.getField("footer", "footer_tagline").where, "Footer brand tooltip");
  for (const page of R.pages) for (const f of page.fields) {
    assert.ok(f.label && f.where && f.default, page.key + "." + f.key);
    assert.ok(["text", "textarea", "image"].includes(f.type), f.key);
    assert.ok(Number.isInteger(f.max) && f.max > 0, f.key);
  }
  const favicon = R.getField("general", "favicon_url");
  assert.equal(favicon.type, "image");
  assert.equal(favicon.default, "pfp.webp");
  assert.equal(favicon.max, 1000);
  assert.equal(favicon.maxBytes, 512 * 1024);
  assert.deepEqual(favicon.accept, ["image/png", "image/webp"]);
  assert.match(favicon.hint, /Browsers cache favicons hard/);
  assert.equal(R.getField("welcome", "gate_icon_url").default, "assets/img/peek.webp");
});

test("lookup helpers", () => {
  assert.equal(R.getPage("home").label, "Home");
  assert.equal(R.getPage("navigation").label, "Navigation");
  assert.equal(R.getPage("bogus"), null);
  assert.equal(R.getField("home", "lede_studio"), null);
  assert.equal(R.findField("lede_studio").page.key, "studio");
  assert.equal(R.findField("nope"), null);
});

test("validateContent trims and omits empty fields", () => {
  const r = R.validateContent("home", { hero_tagline: "  Hi  ", cta_button: "   ", cta_kicker: "" });
  assert.deepEqual(r, { ok: true, message: "", value: { hero_tagline: "Hi" } });
  assert.deepEqual(R.validateContent("footer", {}).value, {});
});

test("validateContent strict allowlist", () => {
  for (const [page, content] of [
    ["bogus", {}],
    ["home", null],
    ["home", []],
    ["home", { unknown_field: "x" }],
    ["home", { lede_studio: "wrong page" }],
    ["home", { hero_tagline: 42 }],
    ["general", { brand_name: "x".repeat(41) }],
    ["general", { brand_icon_url: "http://example.com/a.png" }],
    ["general", { brand_icon_url: "not a url" }],
    ["general", { brand_icon_url: "https://example.com/" + "a".repeat(1000) }]
  ]) {
    const r = R.validateContent(page, content);
    assert.equal(r.ok, false, JSON.stringify(content));
    assert.equal(r.value, null);
    assert.ok(r.message);
  }
  const img = R.validateContent("general", { brand_icon_url: "https://example.com/a.png" });
  assert.deepEqual(img.value, { brand_icon_url: "https://example.com/a.png" });
});

test("explicit reset (null) is distinct from never customized (absent)", () => {
  const r = R.validateContent("studio", { lede_studio: null, heading_studio: "  " });
  assert.deepEqual(r, { ok: true, message: "", value: { lede_studio: null } });
  assert.deepEqual(R.normalizeContent("studio", { lede_studio: null, bogus: 1 }),
    { lede_studio: null });
  assert.deepEqual(R.normalizeContent("studio", { lede_studio: "" }), {});
  assert.equal(R.contentEquals("studio", { lede_studio: null }, {}), false);
  assert.equal(R.contentEquals("studio", { lede_studio: null }, { lede_studio: null }), true);
  assert.equal(R.contentEquals("studio", { lede_studio: " Hi " }, { lede_studio: "Hi" }), true);
  assert.equal(R.contentEquals("studio", {}, { lede_studio: "" }), true);
});

test("required template placeholders validated in registry and server path", () => {
  const templates = R.pages.flatMap(page => page.fields
    .filter(field => field.placeholders.length)
    .map(field => ({ page, field })));
  assert.equal(templates.length, 32, "template field count is deliberate");
  for (const { page, field } of templates) {
    assert.deepEqual(field.placeholders, R.placeholdersIn(field.default), field.key);
    assert.match(field.hint, /Required placeholder/, field.key);
    assert.equal(R.validateContent(page.key, { [field.key]: field.default }).ok, true, field.key);
    for (const name of field.placeholders) {
      const missing = field.default.replaceAll("{" + name + "}", "value");
      const checked = R.validateContent(page.key, { [field.key]: missing });
      assert.equal(checked.ok, false, field.key + " missing {" + name + "}");
      assert.match(checked.message, new RegExp("\\{" + name + "\\}"), field.key);
      assert.deepEqual(R.normalizeContent(page.key, { [field.key]: missing }), {},
        field.key + " invalid published value falls back instead of rendering broken text");
    }
    assert.equal(R.validateContent(page.key,
      { [field.key]: field.default + " {unknownPlaceholder}" }).ok, false, field.key + " unknown");
    assert.equal(R.validateContent(page.key,
      { [field.key]: field.default + " {" }).ok, false, field.key + " malformed");
  }
  assert.equal(R.validateContent("faq", {
    faq_count_filtered_template: "{count} total, showing {shown} ({shown})"
  }).ok, true, "placeholder order/repetition may change");
  assert.equal(R.validateContent("faq", { faq_count_template: null }).ok, true,
    "explicit reset still forces the valid default");
  for (const page of R.pages) for (const field of page.fields) {
    if (field.placeholders.length) continue;
    const base = field.type === "image" ? "https://example.com/image.png" : "Custom text";
    for (const bad of [" {title}", " {", " }", " {{title}}", " {9x}", " {_x}", " { title }"]) {
      assert.equal(R.validateContent(page.key, { [field.key]: base + bad }).ok, false,
        field.key + " must not introduce literal placeholder/brace" + bad);
    }
  }
  const mixed = R.validateContent("works", { works_count_template: "{shown} {bogus}" });
  assert.match(mixed.message, /missing \{total\}, \{unit\}/);
  assert.match(mixed.message, /unknown placeholder \{bogus\}/);
});

test("Stage 2B-3 review: no dead fields, PVText sinks escaped, single-pass templates", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { join } = await import("node:path");
  const root = new URL("..", import.meta.url).pathname;
  const walk = dir => readdirSync(join(root, dir), { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
  const publicFiles = ["index.html", "site-enhancements.js", "studio-console-7f3c9a.html",
    ...walk("assets/js")].filter(f => !f.endsWith("content-registry.js") && !f.includes("/admin/"));
  const source = publicFiles.map(f => readFileSync(join(root, f), "utf8")).join("\n");
  const dynamic = /^(works_category_sub_|track_status_|seo_title_|heading_.*_em$|cta_heading_em$)/;
  const fields = R.pages.flatMap(p => p.fields);
  assert.deepEqual(fields.filter(f => f.retired).map(f => f.key).sort(),
    ["footer_company", "footer_services_2", "navigation_commission_2"]);
  const dead = fields.filter(f => !f.retired).map(f => f.key)
    .filter(key => !source.includes(key) && !dynamic.test(key));
  assert.deepEqual(dead, [], "registry fields must render somewhere public");

  const sections = readFileSync(join(root, "assets/js/alt4-sections.js"), "utf8");
  assert.match(sections, /esc\(window\.PVText\("works_empty_title"/,
    "works empty title must be escaped before innerHTML");
  assert.doesNotMatch(source, /\.innerHTML\s*=\s*window\.PVText\(/,
    "no raw PVText innerHTML sink");

  const shell = readFileSync(join(root, "assets/js/alt4-shell.js"), "utf8");
  assert.match(shell, /replace\(\/\\\{/, "PVText substitution is single-pass");
  assert.doesNotMatch(shell, /out\.split\("\{" \+ name/,
    "PVText must not re-expand placeholders inside substituted values");
});
