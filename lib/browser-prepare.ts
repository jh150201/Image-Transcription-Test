import { otsuThreshold } from "./otsu";
import { sealBand } from "./seal-line";
import type { Prep } from "./types";

const PIXEL_LIMIT = 40_000_000;

export class PhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhotoError";
  }
}

export type Photo = {
  canvas: HTMLCanvasElement;
  mean: number;
};

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  return canvas;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new PhotoError("Este navegador no puede leer la imagen.");
  return ctx;
}

export async function loadPhoto(file: File): Promise<Photo> {
  if (!file.type.startsWith("image/")) throw new PhotoError("Ese archivo no es una imagen.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoError("Ese archivo no es una imagen que pueda leer. Usa JPG, PNG o WebP.");
  }
  if (!bitmap.width || !bitmap.height) {
    bitmap.close();
    throw new PhotoError("La imagen llegó vacía.");
  }
  if (bitmap.width * bitmap.height > PIXEL_LIMIT) {
    bitmap.close();
    throw new PhotoError("La imagen es demasiado grande. Acércala o recórtala.");
  }
  const canvas = canvasOf(bitmap.width, bitmap.height);
  const ctx = context(canvas);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let sum = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    sum += pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
  }
  return { canvas, mean: sum / (pixels.length / 4) };
}

function fitted(source: HTMLCanvasElement, minSide: number, maxSide: number, angle = 0): HTMLCanvasElement {
  const radians = (angle * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const turnedW = Math.max(1, Math.round(source.width * cos + source.height * sin));
  const turnedH = Math.max(1, Math.round(source.width * sin + source.height * cos));
  const long = Math.max(turnedW, turnedH);
  const scale = long > maxSide ? maxSide / long : long < minSide ? minSide / long : 1;
  const width = Math.max(1, Math.round(turnedW * scale));
  const height = Math.max(1, Math.round(turnedH * scale));
  const canvas = canvasOf(width, height);
  const ctx = context(canvas);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.rotate(radians);
  ctx.scale(scale, scale);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

function edit(source: HTMLCanvasElement, paint: (image: ImageData) => void): HTMLCanvasElement {
  const copy = canvasOf(source.width, source.height);
  const ctx = context(copy);
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, copy.width, copy.height);
  paint(image);
  ctx.putImageData(image, 0, 0);
  return copy;
}

function grayscale(image: ImageData) {
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const value = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
}

function negate(image: ImageData) {
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
    data[i + 3] = 255;
  }
}

function normalise(image: ImageData) {
  const data = image.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    min = Math.min(min, data[i]);
    max = Math.max(max, data[i]);
  }
  const span = Math.max(1, max - min);
  for (let i = 0; i < data.length; i += 4) {
    const value = ((data[i] - min) * 255) / span;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
}

function sharpen(image: ImageData) {
  const source = new Uint8ClampedArray(image.data);
  const width = image.width;
  const height = image.height;
  const kernel = [0, -1, 0, -1, 5, -1, 0, -1, 0];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      let total = 0;
      let index = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          total += source[((y + dy) * width + (x + dx)) * 4] * kernel[index];
          index += 1;
        }
      }
      const value = Math.max(0, Math.min(255, total));
      const pixel = (y * width + x) * 4;
      image.data[pixel] = image.data[pixel + 1] = image.data[pixel + 2] = value;
      image.data[pixel + 3] = 255;
    }
  }
}

function threshold(image: ImageData) {
  const gray = new Uint8Array(image.width * image.height);
  for (let i = 0; i < gray.length; i += 1) gray[i] = image.data[i * 4];
  const limit = otsuThreshold(gray);
  const data = image.data;
  for (let i = 0; i < gray.length; i += 1) {
    const value = gray[i] > limit ? 255 : 0;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = value;
    data[i * 4 + 3] = 255;
  }
}

function enhance(source: HTMLCanvasElement, angle: number, invert: boolean): HTMLCanvasElement {
  return edit(fitted(source, 1400, 2000, angle), (image) => {
    grayscale(image);
    if (invert) negate(image);
    normalise(image);
    sharpen(image);
  });
}

function binarize(source: HTMLCanvasElement, invert: boolean, minSide: number, maxSide: number): HTMLCanvasElement {
  return edit(fitted(source, minSide, maxSide), (image) => {
    grayscale(image);
    if (invert) negate(image);
    threshold(image);
  });
}

function grayOf(source: HTMLCanvasElement): Uint8Array {
  const ctx = context(source);
  const image = ctx.getImageData(0, 0, source.width, source.height);
  const gray = new Uint8Array(source.width * source.height);
  for (let i = 0, pixel = 0; i < image.data.length; i += 4, pixel += 1) {
    gray[pixel] = image.data[i] * 0.299 + image.data[i + 1] * 0.587 + image.data[i + 2] * 0.114;
  }
  return gray;
}

function franja(source: HTMLCanvasElement): HTMLCanvasElement {
  const base = fitted(source, 700, 1200, 0);
  const band = sealBand(grayOf(base), base.width, base.height);
  if (!band) return enhance(source, 0, false);
  const scale = 220 / band.height;
  const canvas = canvasOf(band.width * scale, band.height * scale);
  const ctx = context(canvas);
  ctx.drawImage(base, band.left, band.top, band.width, band.height, 0, 0, canvas.width, canvas.height);
  return edit(canvas, (image) => {
    grayscale(image);
    normalise(image);
    sharpen(image);
  });
}

export async function preparePhoto(photo: Photo, prep: Prep): Promise<HTMLCanvasElement> {
  const source = photo.canvas;
  if (prep === "contraste") return binarize(source, false, 1600, 2200);
  if (prep === "oscuro-binario") return binarize(source, true, 1600, 2200);
  if (prep === "numeros") return binarize(source, false, 1800, 2400);
  if (prep === "giro90") return enhance(source, 90, false);
  if (prep === "giro180") return enhance(source, 180, false);
  if (prep === "giro270") return enhance(source, 270, false);
  if (prep === "giro15") return enhance(source, 15, false);
  if (prep === "giro-15") return enhance(source, -15, false);
  if (prep === "franja") return franja(source);
  if (prep === "oscuro") return enhance(source, 0, true);
  return enhance(source, 0, false);
}
