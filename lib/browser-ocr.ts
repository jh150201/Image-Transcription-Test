import { createWorker, type PSM } from "tesseract.js";
import { loadPhoto, PhotoError, preparePhoto, type Photo } from "./browser-prepare";
import type { Attempt, Method, MethodPlan } from "./types";
import { runCascade, type CascadeResult } from "./transcribe";

type Engine = Awaited<ReturnType<typeof createWorker>>;

let enginePromise: Promise<Engine> | null = null;

function languagePath(): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${window.location.origin}${base}/tessdata`;
}

function engine(): Promise<Engine> {
  if (!enginePromise) {
    enginePromise = createWorker("spa+eng", 1, {
      langPath: languagePath(),
      gzip: true,
    });
  }
  return enginePromise;
}

async function recognize(image: HTMLCanvasElement, method: Method) {
  const worker = await engine();
  await worker.setParameters({
    tessedit_pageseg_mode: method.psm as PSM,
    tessedit_char_whitelist: method.whitelist,
    preserve_interword_spaces: "1",
    user_defined_dpi: "300",
  });
  const result = await worker.recognize(image);
  return {
    text: result.data.text ?? "",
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
    onPlan: (methods) => {
      options.onPlan?.(methods.map((method) => ({ id: method.id, label: method.label, detail: method.detail })));
    },
    onMore: (methods) => {
      options.onMore?.(methods.map((method) => ({ id: method.id, label: method.label, detail: method.detail })));
    },
    onAttempt: options.onAttempt,
  });
}
