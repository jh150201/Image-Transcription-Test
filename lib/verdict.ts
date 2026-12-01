import type { Attempt } from "./types";

export function cleanText(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function normalizeReading(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function levenshtein(left: string, right: string): number {
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 0; i < left.length; i += 1) {
    const current = [i + 1];
    for (let j = 0; j < right.length; j += 1) {
      const cost = left[i] === right[j] ? 0 : 1;
      current[j + 1] = Math.min(current[j] + 1, previous[j + 1] + 1, previous[j] + cost);
    }
    previous = current;
  }
  return previous[right.length];
}

export function similarity(text: string, expected: string): number {
  const left = normalizeReading(text);
  const right = normalizeReading(expected);
  if (!left && !right) return 1;
  if (!left || !right) return 0;
  const distance = levenshtein(left, right);
  return 1 - distance / Math.max(left.length, right.length);
}

export function matchesExpected(text: string, expected: string): boolean {
  const want = normalizeReading(expected);
  const got = normalizeReading(text);
  if (!want || !got) return false;
  if (want === got || similarity(text, expected) >= 0.9) return true;
  return want.length >= 4 && got.includes(want);
}

export function extractNumbers(text: string): string[] {
  const found = text.match(/\d[\d./:-]*\d|\d/g) ?? [];
  const unique: string[] = [];
  for (const item of found) {
    const value = item.trim();
    if (value && !unique.includes(value)) unique.push(value);
  }
  return unique;
}

export function collectNumbers(attempts: Attempt[]): string[] {
  const unique: string[] = [];
  const ranked = [...attempts].sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === "digits" ? -1 : 1;
    return right.confidence - left.confidence;
  });
  for (const attempt of ranked) {
    for (const value of attempt.numbers) {
      if (!unique.includes(value)) unique.push(value);
    }
  }
  return unique.slice(0, 12);
}

function readingPool(attempts: Attempt[]): Attempt[] {
  const usable = attempts.filter((attempt) => attempt.text.trim());
  const text = usable.filter((attempt) => attempt.kind === "text" && !looksLikeStamp(attempt.text));
  return text.length ? text : usable;
}

export function agreementWinner(attempts: Attempt[]): Attempt | null {
  const groups = new Map<string, Attempt[]>();
  for (const attempt of readingPool(attempts)) {
    const key = normalizeReading(attempt.text);
    if (key.length < 2) continue;
    const list = groups.get(key) ?? [];
    list.push(attempt);
    groups.set(key, list);
  }
  let best: Attempt | null = null;
  let bestCount = 1;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const top = [...list].sort((left, right) => right.confidence - left.confidence)[0];
    if (!best || list.length > bestCount || (list.length === bestCount && top.confidence > best.confidence)) {
      best = top;
      bestCount = list.length;
    }
  }
  return best;
}

export function looksLikeStamp(text: string): boolean {
  return /-?\d{1,3}\.\d{4,}/.test(text) || /UTC/i.test(text);
}

export function quality(text: string, confidence: number): number {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return 0;
  const letters = clean.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]/g)?.length ?? 0;
  const ratio = letters / clean.length;
  const weird = clean.match(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\s.,:;+\-/()#°%¿?¡!]/g)?.length ?? 0;
  let score = confidence * 0.65 + Math.min(clean.length, 48) * 0.35 + ratio * 18 - weird * 4;
  if (normalizeReading(clean).length < 2) score -= 30;
  if (looksLikeStamp(clean)) score -= 36;
  return score;
}

export function chooseWinner(attempts: Attempt[], expected: string): Attempt | null {
  const usable = attempts.filter((attempt) => attempt.text.trim());
  if (!usable.length) return null;
  if (!expected.trim()) {
    const serial = [...usable]
      .filter((attempt) => /^\d{6,8}$/.test(attempt.text.replace(/\s/g, "")) && attempt.confidence >= 40)
      .sort((left, right) => right.confidence - left.confidence)[0];
    if (serial) return serial;
    const agreed = agreementWinner(attempts);
    if (agreed && agreed.confidence >= 64) return agreed;
    return (
      [...readingPool(attempts)].sort((left, right) => {
        const score = quality(right.text, right.confidence) - quality(left.text, left.confidence);
        return Math.abs(score) > 0.001 ? score : right.confidence - left.confidence;
      })[0]
    );
  }
  return [...usable].sort((left, right) => {
    const matched = Number(matchesExpected(right.text, expected)) - Number(matchesExpected(left.text, expected));
    if (matched) return matched;
    const closeness = similarity(right.text, expected) - similarity(left.text, expected);
    if (Math.abs(closeness) > 0.001) return closeness;
    return right.confidence - left.confidence;
  })[0];
}

export function shouldStop(attempts: Attempt[], expected: string, pendingIds: string[]): boolean {
  if (!attempts.length) return false;
  if (expected.trim() && attempts.some((attempt) => matchesExpected(attempt.text, expected))) return true;
  if (attempts.some((attempt) => /^\d{7}$/.test(attempt.text.replace(/\s/g, "")) && attempt.confidence >= 40 && !looksLikeStamp(attempt.text))) {
    return true;
  }
  if (attempts.length < 3) return false;
  const numbersPending = pendingIds.some((id) => id.includes("numero"));
  const agreed = agreementWinner(attempts);
  if (agreed && agreed.confidence >= 64) {
    if (numbersPending && !/\d/.test(agreed.text)) return false;
    if (looksLikeStamp(agreed.text) && pendingIds.length) return false;
    return true;
  }
  const winner = chooseWinner(attempts, "");
  if (!winner || normalizeReading(winner.text).length < 2) return false;
  if (looksLikeStamp(winner.text) && pendingIds.length) return false;
  if (numbersPending && !/\d/.test(winner.text)) return false;
  return winner.confidence >= 90;
}
