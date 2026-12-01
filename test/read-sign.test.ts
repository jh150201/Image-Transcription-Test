import assert from "node:assert/strict";
import { after, test } from "node:test";
import sharp from "sharp";
import { recognizeMethod, stopEngine } from "../lib/engine";
import { prepareImage } from "../lib/prepare";
import { runCascade } from "../lib/transcribe";

after(async () => {
  await stopEngine();
});

async function sign(): Promise<Buffer> {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1600" height="360">
      <rect width="100%" height="100%" fill="#10243f"/>
      <text x="80" y="230" font-size="140" font-family="Inter, Noto Sans, sans-serif" font-weight="700" fill="#ffffff">AV. AREQUIPA 1250</text>
    </svg>
  `;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

test("lee un letrero oscuro con letras claras", { timeout: 120_000 }, async () => {
  const result = await runCascade({
    image: await sign(),
    expected: "Av. Arequipa 1250",
    mean: 40,
    prepare: prepareImage,
    recognize: recognizeMethod,
  });
  assert.equal(result.matched, true, result.winner?.text ?? "");
  assert.match(result.winner?.text ?? "", /AREQUIPA/i);
  assert.match(result.winner?.text ?? "", /1250/);
});
