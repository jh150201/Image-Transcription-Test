import { planMethods, rescueMethods } from "./methods";
import type { Attempt, Method, Prep } from "./types";
import { chooseWinner, cleanText, collectNumbers, extractNumbers, matchesExpected, shouldStop, similarity } from "./verdict";

export type Reading = {
  text: string;
  confidence: number;
};

export type CascadeResult = {
  attempts: Attempt[];
  winner: Attempt | null;
  numbers: string[];
  matched: boolean;
  closeness: number | null;
  skipped: string[];
};

export async function runCascade<T, U = T>(options: {
  image: T;
  expected: string;
  mean: number;
  prepare: (image: T, prep: Prep) => Promise<U>;
  recognize: (image: U, method: Method) => Promise<Reading>;
  lead?: Method[];
  onPlan?: (methods: Method[]) => void;
  onMore?: (methods: Method[]) => void;
  onAttempt?: (attempt: Attempt, winner: Attempt | null) => void;
}): Promise<CascadeResult> {
  const expected = options.expected.trim().slice(0, 400);
  const queue = [...(options.lead ?? []), ...planMethods(options.mean, expected)];
  options.onPlan?.(queue);
  const attempts: Attempt[] = [];
  const skipped: string[] = [];
  const prepared = new Map<Prep, Promise<U>>();
  let rescueAdded = false;

  const imageFor = (prep: Prep) => {
    const cached = prepared.get(prep);
    if (cached) return cached;
    const next = options.prepare(options.image, prep);
    prepared.set(prep, next);
    return next;
  };

  while (queue.length) {
    const pendingIds = queue.map((method) => method.id);
    if (shouldStop(attempts, expected, pendingIds)) {
      skipped.push(...pendingIds);
      break;
    }
    const method = queue.shift();
    if (!method) break;
    const started = Date.now();
    let text = "";
    let confidence = 0;
    try {
      const image = await imageFor(method.prep);
      const found = await options.recognize(image, method);
      text = cleanText(found.text);
      confidence = Number.isFinite(found.confidence) ? Math.max(0, Math.min(100, found.confidence)) : 0;
    } catch {
      text = "";
      confidence = 0;
    }
    const attempt: Attempt = {
      id: method.id,
      label: method.label,
      detail: method.detail,
      kind: method.kind,
      text,
      confidence,
      numbers: extractNumbers(text),
      milliseconds: Date.now() - started,
    };
    attempts.push(attempt);
    options.onAttempt?.(attempt, chooseWinner(attempts, expected));
    if (!rescueAdded && queue.length === 0 && !shouldStop(attempts, expected, [])) {
      const winner = chooseWinner(attempts, expected);
      if ((winner?.confidence ?? 0) < 58) {
        rescueAdded = true;
        const extra = rescueMethods();
        queue.push(...extra);
        options.onMore?.(extra);
      }
    }
  }

  const winner = chooseWinner(attempts, expected);
  return {
    attempts,
    winner,
    numbers: collectNumbers(attempts),
    matched: Boolean(expected && winner && matchesExpected(winner.text, expected)),
    closeness: expected && winner ? similarity(winner.text, expected) : null,
    skipped,
  };
}
