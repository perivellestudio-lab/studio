import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("Vercel Analytics static script is installed once before </body>", () => {
  const tag = '<script defer src="/_vercel/insights/script.js"></script>';
  assert.equal(index.split(tag).length - 1, 1);
  assert.ok(index.indexOf(tag) < index.indexOf("</body>"));
  assert.ok(!index.includes("@vercel/analytics"));
});
