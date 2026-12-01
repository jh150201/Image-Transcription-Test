import assert from "node:assert/strict";
import { test } from "node:test";
import { otsuThreshold } from "../lib/otsu";

test("separa una imagen en dos tonos", () => {
  const pixels = Buffer.alloc(200);
  pixels.fill(20, 0, 120);
  pixels.fill(230, 120);
  const threshold = otsuThreshold(pixels);
  assert.equal(20 > threshold, false);
  assert.equal(230 > threshold, true);
});
