import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const OG = "https://www.perivellestudio.com/assets/img/og-banner.jpg";

test("og:image is an absolute JPG URL, declared once with size", () => {
  const tag = `<meta property="og:image" content="${OG}">`;
  assert.equal(index.split(tag).length - 1, 1);
  assert.ok(!index.includes('property="og:image" content="/'));
  assert.ok(index.includes('<meta property="og:image:width" content="1200">'));
  assert.ok(index.includes('<meta property="og:image:height" content="630">'));
  assert.ok(index.includes('<meta property="og:url" content="https://www.perivellestudio.com/">'));
});

test("twitter card mirrors the OG image", () => {
  assert.ok(index.includes('<meta name="twitter:card" content="summary_large_image">'));
  assert.ok(index.includes(`<meta name="twitter:image" content="${OG}">`));
});

test("og-banner.jpg exists, is JPEG, under 300KB", () => {
  const path = new URL("../assets/img/og-banner.jpg", import.meta.url);
  const buf = readFileSync(path);
  assert.equal(buf[0], 0xff);
  assert.equal(buf[1], 0xd8);
  assert.ok(statSync(path).size < 300_000);
});
