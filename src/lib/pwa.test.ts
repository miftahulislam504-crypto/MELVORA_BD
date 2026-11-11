import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import manifest from "../app/manifest";

const publicFile = (path: string) => join(process.cwd(), "public", path.replace(/^\//, ""));

test("manifest: installable shape (name, standalone, start inside scope)", () => {
  const m = manifest();
  assert.equal(m.name, "MELVORA BD");
  assert.equal(m.display, "standalone");
  assert.ok(m.start_url?.startsWith(m.scope ?? "/"));
  assert.match(String(m.theme_color), /^#[0-9a-f]{6}$/i);
});

test("manifest: has 192 and 512 icons and a maskable one, and every icon file exists", () => {
  const icons = manifest().icons ?? [];
  const sizes = icons.map((i) => i.sizes);
  assert.ok(sizes.includes("192x192") && sizes.includes("512x512"));
  assert.ok(icons.some((i) => i.purpose === "maskable"));
  for (const icon of icons) assert.ok(existsSync(publicFile(icon.src)), `${icon.src} is missing`);
});

test("manifest: shortcut addresses are real shop pages", () => {
  for (const shortcut of manifest().shortcuts ?? []) assert.ok(["/shop", "/track", "/cart"].includes(shortcut.url));
});

test("service worker: only static files are cached, never pages, API, cart or admin", () => {
  const source = readFileSync(publicFile("/sw.js"), "utf8");
  const match = source.match(/function isStaticAsset\(pathname\) \{\s*return ([^;]+);/);
  assert.ok(match, "isStaticAsset not found");
  const rule = match[1];
  for (const banned of ["/api", "/admin", "/cart", "/checkout", "/account", "/product", "/shop"]) assert.ok(!rule.includes(`"${banned}`), `${banned} must not be cached`);
  assert.ok(source.includes('request.method !== "GET"'));
  assert.ok(existsSync(publicFile("/offline.html")));
});
