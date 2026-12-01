import { createWorker, type PSM } from "tesseract.js";
import { loadPhoto, PhotoError, preparePhoto, type Photo } from "./browser-prepare";
import { sealLineMethod } from "./methods";
import { repairSealDigits, sealBand, type Box } from "./seal-line";
import type { Attempt, Method, MethodPlan } from "./types";
import { runCascade, type CascadeResult } from "./transcribe";

type Engine = Awaited<ReturnType<typeof createWorker>>;

let enginePromise: Promise<Engine> | null = null;
let englishPromise: Promise<Engine> | null = null;

function languagePath(): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${window.location.origin}${base}/tessdata`;
}

function openWorker(languages: string): Promise<Engine> {
  return createWorker(languages, 1, {
    langPath: languagePath(),
    gzip: true,
  });
}

function engine(): Promise<Engine> {
  if (!enginePromise) enginePromise = openWorker("spa+eng");
  return enginePromise;
}

function englishEngine(): Promise<Engine> {
  if (!englishPromise) englishPromise = openWorker("eng");
  return englishPromise;
}

function sealNumber(photo: Photo): boolean {
  const canvas = photo.canvas;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const gray = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0, pixel = 0; i < pixels.length; i += 4, pixel += 1) {
    gray[pixel] = pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
  }
  return sealBand(gray, canvas.width, canvas.height) !== null;
}

async function recognize(image: HTMLCanvasElement, method: Method) {
  const worker = method.id === "numero-precinto" ? await englishEngine() : await engine();
  await worker.setParameters({
    tessedit_pageseg_mode: method.psm as PSM,
    tessedit_char_whitelist: method.whitelist,
    preserve_interword_spaces: "1",
    user_defined_dpi: "300",
  });
  const result = await worker.recognize(image);
  let text = result.data.text ?? "";
  if (method.id === "numero-precinto") {
    const ctx = image.getContext("2d", { willReadFrequently: true });
    const pixels = ctx?.getImageData(0, 0, image.width, image.height).data;
    if (pixels) {
      const gray = new Uint8Array(image.width * image.height);
      for (let i = 0, pixel = 0; i < pixels.length; i += 4, pixel += 1) {
        gray[pixel] = pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
      }
      const word = (result.data.words ?? []).find((item) => /\d{6,8}/.test(item.text ?? ""));
      text = repairSealDigits(text, gray, image.width, image.height, word?.bbox as Box | undefined);
      const line = result.data.confidence ?? 0;
      const wordConfidence = word?.confidence ?? 0;
      return {
        text,
        confidence: /^\d{7}$/.test(text) ? Math.max(line, wordConfidence, 48) : /^\d{6,8}$/.test(text) ? Math.max(line, wordConfidence) : line,
      };
    }
  }
  return {
    text,
    confidence: result.data.confidence ?? 0,
  };
}

export async function readPhoto(options: {
  file: File;
  expected: string;
  onPlan?: (methods: MethodPlan[]) => void;
  onMore?: (methods: MethodPlan[]) => void;
  onAttempt?: (attempt: Attempt, winner: Attempt | null) => void;
}): Promise<CascadeResult> {
  let photo: Photo;
  try {
    photo = await loadPhoto(options.file);
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError("No pude leer esa imagen. Prueba con otra foto, más cerca y con luz pareja.");
  }
  return runCascade({
    image: photo,
    expected: options.expected,
    mean: photo.mean,
    prepare: preparePhoto,
    recognize,
    lead: sealNumber(photo) ? [sealLineMethod()] : [],
    onPlan: (methods) => {
      options.onPlan?.(methods.map((method) => ({ id: method.id, label: method.label, detail: method.detail })));
    },
    onMore: (methods) => {
      options.onMore?.(methods.map((method) => ({ id: method.id, label: method.label, detail: method.detail })));
    },
    onAttempt: options.onAttempt,
  });
}
