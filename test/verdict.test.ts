import assert from "node:assert/strict";
import { test } from "node:test";
import type { Attempt } from "../lib/types";
import { chooseWinner, looksLikeStamp, matchesExpected, normalizeReading, quality, shouldStop, similarity } from "../lib/verdict";

function attempt(partial: Partial<Attempt> & Pick<Attempt, "id" | "text" | "confidence">): Attempt {
  return {
    label: partial.id,
    detail: "",
    kind: "text",
    numbers: [],
    milliseconds: 1,
    ...partial,
  };
}

test("ignora acentos, espacios y puntuación al comparar", () => {
  assert.equal(normalizeReading("Av. Arequipa 1250"), normalizeReading("AV AREQUIPA 1250"));
  assert.equal(matchesExpected("AV. AREQUIPA 1250", "Av. Arequipa 1250"), true);
  assert.equal(matchesExpected("Placa AV. AREQUIPA 1250", "Arequipa 1250"), true);
  assert.equal(matchesExpected("125", "1250"), false);
  assert.ok(similarity("CALLE UNION 18", "Calle Unión 18") > 0.9);
});

test("si dos métodos coinciden, esa lectura gana aunque otra tenga más confianza", () => {
  const attempts = [
    attempt({ id: "gris-bloque", text: "CALLE UNION 18", confidence: 72 }),
    attempt({ id: "letrero-nitido", text: "Calle Unión 18", confidence: 81 }),
    attempt({ id: "texto-suelto", text: "XYZ", confidence: 99 }),
  ];
  assert.equal(chooseWinner(attempts, "")?.text, "Calle Unión 18");
  assert.equal(shouldStop(attempts, "", ["solo-numeros"]), true);
});

test("no se detiene en la primera lectura alta si todavía no hay acuerdo", () => {
  const attempts = [attempt({ id: "gris-bloque", text: "CALLE UNION 18", confidence: 96 })];
  assert.equal(shouldStop(attempts, "", ["letrero-nitido"]), false);
});

test("el sello de coordenadas no le gana al número del precinto", () => {
  assert.equal(looksLikeStamp("-7.15929, -78.52464 29/11/26 07:30 (UTC-05:00)"), true);
  assert.equal(looksLikeStamp("6452690"), false);
  assert.ok(quality("6452690", 48) > quality("-7.15929, -78.52464", 70));
  const attempts = [
    attempt({ id: "gris-bloque", text: "-7.15929, -78.52464", confidence: 72 }),
    attempt({ id: "solo-numeros", text: "6452690", confidence: 46, kind: "digits" }),
  ];
  assert.equal(chooseWinner(attempts, "")?.text, "6452690");
  assert.equal(shouldStop([attempts[0]], "", ["giro-poco"]), false);
});

test("un número esperado detiene la cascada en cuanto aparece", () => {
  const attempts = [attempt({ id: "solo-numeros", kind: "digits", text: "1250", confidence: 70 })];
  assert.equal(matchesExpected("1250", "1250"), true);
  assert.equal(shouldStop(attempts, "1250", ["gris-bloque"]), true);
  assert.equal(chooseWinner(attempts, "1250")?.text, "1250");
});

test("sin dígitos no se detiene mientras quede la pasada de números", () => {
  const attempts = [
    attempt({ id: "gris-bloque", text: "SIN NUMERO", confidence: 80 }),
    attempt({ id: "letrero-nitido", text: "SIN NUMERO", confidence: 84 }),
    attempt({ id: "texto-suelto", text: "SIN NUMERO", confidence: 86 }),
  ];
  assert.equal(shouldStop(attempts, "", ["solo-numeros"]), false);
  assert.equal(shouldStop(attempts, "", []), true);
});
