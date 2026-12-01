import assert from "node:assert/strict";
import { test } from "node:test";
import { repairSealDigits, sealBand } from "../lib/seal-line";

function paint(draw: (ink: (x: number, y: number) => void) => void): { gray: Uint8Array; width: number; height: number } {
  const width = 160;
  const height = 48;
  const gray = new Uint8Array(width * height).fill(255);
  draw((x, y) => {
    if (x >= 0 && y >= 0 && x < width && y < height) gray[y * width + x] = 0;
  });
  return { gray, width, height };
}

test("un 6 abierto al inicio del precinto no se lee como 0", () => {
  const { gray, width, height } = paint((ink) => {
    for (let x = 4; x < 8; x += 1) for (let y = 2; y < 8; y += 1) ink(x, y);
    for (let x = 2; x < 18; x += 1) for (let y = 18; y < 42; y += 1) ink(x, y);
    for (let glyph = 1; glyph < 7; glyph += 1) {
      const left = 8 + glyph * 22;
      for (let x = left; x < left + 14; x += 1) for (let y = 4; y < 42; y += 1) ink(x, y);
    }
  });
  const fixed = repairSealDigits("0452690", gray, width, height, { x0: 0, y0: 0, x1: width, y1: height });
  assert.equal(fixed, "6452690");
});

test("la franja queda debajo del código de barras, no en el borde", () => {
  const width = 400;
  const height = 140;
  const gray = new Uint8Array(width * height).fill(255);
  for (let x = 160; x < 300; x += 1) {
    if (Math.floor(x / 3) % 2 === 0) {
      for (let y = 36; y < 52; y += 1) gray[y * width + x] = 0;
    }
  }
  const band = sealBand(gray, width, height);
  assert.ok(band);
  assert.ok(band.top >= 48, `top ${band.top}`);
  assert.ok(band.top + band.height > 80);
  assert.ok(band.left < 200 && band.left + band.width > 280);
});

test("un 0 cerrado al inicio se queda en 0", () => {
  const { gray, width, height } = paint((ink) => {
    for (let glyph = 0; glyph < 7; glyph += 1) {
      const left = 4 + glyph * 22;
      for (let x = left; x < left + 14; x += 1) for (let y = 4; y < 42; y += 1) ink(x, y);
    }
  });
  const fixed = repairSealDigits("0452690", gray, width, height, { x0: 0, y0: 0, x1: width, y1: height });
  assert.equal(fixed, "0452690");
});
