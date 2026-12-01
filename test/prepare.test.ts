import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { prepareImage } from "../lib/prepare";

test("invertir una foto no la deja transparente", async () => {
  const image = await sharp({
    create: { width: 48, height: 48, channels: 4, background: { r: 16, g: 36, b: 63, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const prepared = await prepareImage(image, "oscuro");
  const { data, info } = await sharp(prepared).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let transparent = 0;
  for (let i = 0; i < info.width * info.height; i += 1) {
    if (data[i * 4 + 3] === 0) transparent += 1;
  }
  assert.equal(transparent, 0);
  assert.ok(info.width >= 48);
});
