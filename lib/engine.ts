import path from "node:path";
import { createWorker, type PSM } from "tesseract.js";
import type { Method } from "./types";
import type { Reading } from "./transcribe";

type Engine = Awaited<ReturnType<typeof createWorker>>;

type Store = {
  engine?: Promise<Engine>;
  chain?: Promise<void>;
  pending?: number;
};

const store = globalThis as typeof globalThis & { __letrero?: Store };

function memory(): Store {
  if (!store.__letrero) store.__letrero = {};
  return store.__letrero;
}

function engine(): Promise<Engine> {
  const current = memory();
  if (!current.engine) {
    current.engine = createWorker("spa+eng", 1, {
      langPath: path.join(process.cwd(), "tessdata"),
      cachePath: path.join("/tmp", "letrero-tess"),
      gzip: true,
    });
  }
  return current.engine;
}

export function queueDepth(): number {
  return memory().pending ?? 0;
}

export function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const current = memory();
  if ((current.pending ?? 0) >= 2) {
    const error = new Error("busy") as Error & { code: string };
    error.code = "busy";
    return Promise.reject(error);
  }
  current.pending = (current.pending ?? 0) + 1;
  const previous = current.chain ?? Promise.resolve();
  const run = previous.then(job, job);
  current.chain = run.then(
    () => undefined,
    () => undefined
  );
  return run.finally(() => {
    current.pending = Math.max(0, (current.pending ?? 1) - 1);
  });
}

export async function stopEngine(): Promise<void> {
  const current = memory();
  const pending = current.engine;
  current.engine = undefined;
  if (!pending) return;
  const worker = await pending;
  await worker.terminate();
}

export async function recognizeMethod(image: Buffer, method: Method): Promise<Reading> {
  const worker = await engine();
  await worker.setParameters({
    tessedit_pageseg_mode: method.psm as PSM,
    tessedit_char_whitelist: method.whitelist,
    preserve_interword_spaces: "1",
    user_defined_dpi: "300",
  });
  const result = await worker.recognize(image, {}, { text: true });
  return {
    text: result.data.text ?? "",
    confidence: result.data.confidence ?? 0,
  };
}
