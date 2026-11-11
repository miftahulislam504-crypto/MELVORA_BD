import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { absoluteImageUrl, makeWebp } from "./images";

test("builds encoded absolute urls", () => {
  assert.equal(absoluteImageUrl("https://x.test/", "1669471845hoodie 2.jpg"), "https://x.test/1669471845hoodie%202.jpg");
  assert.equal(absoluteImageUrl("https://x.test", "/images/a%20b.jpg"), "https://x.test/images/a%20b.jpg");
  assert.equal(absoluteImageUrl("https://x.test", "https://cdn.test/a.jpg"), "https://cdn.test/a.jpg");
});

test("converts to webp at gallery and card sizes", async () => {
  const input = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#ffffff" } }).png().toBuffer();
  const { main, thumb } = await makeWebp(input);
  const [m, t] = await Promise.all([sharp(main).metadata(), sharp(thumb).metadata()]);
  assert.equal(m.format, "webp");
  assert.equal(m.width, 900);
  assert.equal(t.width, 400);
});
