import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { findSeal } from "../lib/frame";

async function rotatedSeal(degrees: number): Promise<Buffer> {
  const tag = await sharp({
    create: { width: 220, height: 78, channels: 3, background: { r: 196, g: 48, b: 52 } },
  })
    .png()
    .toBuffer();
  return sharp({
    create: { width: 420, height: 420, channels: 3, background: { r: 236, g: 232, b: 224 } },
  })
    .composite([{ input: tag, gravity: "centre" }])
    .rotate(degrees, { background: { r: 236, g: 232, b: 224 } })
    .png()
    .toBuffer();
}

test("endereza un precinto rojo girado", async () => {
  const source = await rotatedSeal(37);
  const { data, info } = await sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const seal = findSeal(data, info.width, info.height);
  assert.ok(seal, "encuentra el precinto");
  const turned = await sharp(source)
    .extract({ left: seal.left, top: seal.top, width: seal.width, height: seal.height })
    .rotate(seal.angle, { background: { r: 236, g: 232, b: 224 } })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let minX = turned.info.width;
  let minY = turned.info.height;
  let maxX = 0;
  let maxY = 0;
  let count = 0;
  for (let y = 0; y < turned.info.height; y += 1) {
    for (let x = 0; x < turned.info.width; x += 1) {
      const index = (y * turned.info.width + x) * 3;
      const red = turned.data[index] > turned.data[index + 1] + 40 && turned.data[index] > 120;
      if (!red) continue;
      count += 1;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  assert.ok(boxW > boxH, `el lado largo queda horizontal (${boxW}x${boxH})`);
  assert.ok(count / (boxW * boxH) > 0.55, "el precinto queda alineado con el borde");
});
