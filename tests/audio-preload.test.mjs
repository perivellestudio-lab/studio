import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const index = read("index.html");
const shell = read("assets/js/alt4-shell.js");
const sections = read("assets/js/alt4-sections.js");

test("main player never preloads audio bytes on page load", () => {
  assert.ok(index.includes('<audio id="pvAudioElement" preload="none" crossorigin="anonymous"></audio>'));
  assert.ok(!index.includes('id="pvAudioElement" preload="metadata"'));
  assert.ok(shell.includes('audio.preload = "none";'));
  // play still loads on demand; seek waits for metadata from first play
  assert.ok(shell.includes("audio.play()"));
  assert.ok(shell.includes("pSeek.disabled = !(Number.isFinite(audio.duration)"));
});

test("duration probes wait for their tab and run one at a time", () => {
  assert.ok(sections.includes('var root = $("#worksLibrary");\n    if (!root || root.offsetParent === null) return;'));
  assert.ok(sections.includes('var section = $("#freebies");\n    if (!section || section.offsetParent === null) return;'));
  assert.ok(!sections.includes("next(); next(); next();"));
  // probes share the player cache entry and a per-URL duration cache,
  // so the same MP3 is never probed twice across Works/Freebies
  assert.ok(sections.includes('probe.crossOrigin = "anonymous"; /* same cache entry as the player */'));
  assert.ok(sections.includes("lib.durationBySrc[w.audio] = probe.duration;"));
  assert.ok(sections.includes("lib.durationBySrc[item.previewUrl] = probe.duration;"));
});

test("waveform decode stays play-only and reuses cache", () => {
  assert.ok(sections.includes('fetch(item.previewUrl, { cache: "force-cache" })'));
  assert.ok(sections.includes('cache: "force-cache"'));
});
