import path from "node:path";
import sharp from "sharp";
import { createWorker, type PSM } from "tesseract.js";
import { repairSealDigits, type Box } from "./seal-line";
import type { Method } from "./types";
import type { Reading } from "./transcribe";

type Engine = Awaited<ReturnType<typeof createWorker>>;

type Store = {
  engine?: Promise<Engine>;
  english?: Promise<Engine>;
  chain?: Promise<void>;
  pending?: number;
};

const store = globalThis as typeof globalThis & { __letrero?: Store };

function memory(): Store {
  if (!store.__letrero) store.__letrero = {};
  return store.__letrero;
}

function openWorker(languages: string): Promise<Engine> {
  return createWorker(languages, 1, {
    langPath: path.join(process.cwd(), "tessdata"),
    cachePath: path.join("/tmp", "letrero-tess"),
    gzip: true,
  });
}

function engine(): Promise<Engine> {
  const current = memory();
  if (!current.engine) current.engine = openWorker("spa+eng");
  return current.engine;
}

function englishEngine(): Promise<Engine> {
  const current = memory();
  if (!current.english) current.english = openWorker("eng");
  return current.english;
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
  const pending = [current.engine, current.english];
  current.engine = undefined;
  current.english = undefined;
  await Promise.all(
    pending.map(async (item) => {
      if (!item) return;
      const worker = await item;
      await worker.terminate();
    }),
  );
}

export async function recognizeMethod(image: Buffer, method: Method): Promise<Reading> {
  const worker = method.id === "numero-precinto" ? await englishEngine() : await engine();
  await worker.setParameters({
    tessedit_pageseg_mode: method.psm as PSM,
    tessedit_char_whitelist: method.whitelist,
    preserve_interword_spaces: "1",
    user_defined_dpi: "300",
  });
  const result = method.id === "numero-precinto" ? await worker.recognize(image) : await worker.recognize(image, {}, { text: true });
  let text = result.data.text ?? "";
  if (method.id === "numero-precinto") {
    const gray = await sharp(image).greyscale().raw().toBuffer({ resolveWithObject: true });
    const word = (result.data.words ?? []).find((item) => /\d{6,8}/.test(item.text ?? ""));
    text = repairSealDigits(text, gray.data, gray.info.width ?? 1, gray.info.height ?? 1, word?.bbox as Box | undefined);
    const line = result.data.confidence ?? 0;
    const wordConfidence = word?.confidence ?? 0;
    return {
      text,
      confidence: /^\d{7}$/.test(text) ? Math.max(line, wordConfidence, 48) : /^\d{6,8}$/.test(text) ? Math.max(line, wordConfidence) : line,
    };
  }
  return {
    text,
    confidence: result.data.confidence ?? 0,
  };
}
