import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { prepareImage } from "../lib/prepare";
import { runCascade } from "../lib/transcribe";

async function blank(color: string): Promise<Buffer> {
  return sharp({ create: { width: 32, height: 32, channels: 3, background: color } }).png().toBuffer();
}

test("se detiene al encontrar el texto esperado y no sigue con el resto", async () => {
  const seen: string[] = [];
  const result = await runCascade({
    image: await blank("#102033"),
    expected: "Av. Arequipa 1250",
    mean: 40,
    prepare: prepareImage,
    recognize: async (_image, method) => {
      seen.push(method.id);
      if (method.id === "fondo-oscuro") return { text: "AV. AREQUIPA 1250", confidence: 80 };
      return { text: "ruido", confidence: 30 };
    },
  });
  assert.equal(result.matched, true);
  assert.equal(result.winner?.text, "AV. AREQUIPA 1250");
  assert.deepEqual(result.numbers, ["1250"]);
  assert.equal(seen.includes("solo-numeros"), false);
  assert.ok(seen.length < 5);
});

test("con una foto clara exige tres lecturas y se queda con la repetida", async () => {
  const seen: string[] = [];
  const result = await runCascade({
    image: await blank("#f4f4f4"),
    expected: "",
    mean: 210,
    prepare: prepareImage,
    recognize: async (_image, method) => {
      seen.push(method.id);
      if (method.id === "gris-bloque" || method.id === "letrero-nitido" || method.id === "texto-suelto") {
        return { text: "CALLE UNION 18", confidence: 82 };
      }
      return { text: "otra", confidence: 99 };
    },
  });
  assert.equal(result.winner?.text, "CALLE UNION 18");
  assert.deepEqual(seen, ["gris-bloque", "letrero-nitido", "texto-suelto"]);
  assert.equal(result.numbers.includes("18"), true);
});

test("si ninguna lectura convence, gira la foto", async () => {
  const seen: string[] = [];
  const result = await runCascade({
    image: await blank("#f4f4f4"),
    expected: "",
    mean: 210,
    prepare: prepareImage,
    recognize: async (_image, method) => {
      seen.push(method.id);
      if (method.id === "giro-derecha") return { text: "PLACA 9", confidence: 55 };
      return { text: "basura", confidence: 20 };
    },
  });
  assert.ok(seen.includes("giro-poco"));
  assert.ok(seen.includes("giro-derecha"));
  assert.ok(seen.includes("giro-media"));
  assert.equal(result.winner?.text, "PLACA 9");
});
