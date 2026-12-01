import { findSeal } from "./frame";
import { otsuThreshold } from "./otsu";

export type PhotoFilter = "none" | "contraste" | "invertir" | "precinto" | "binario";

export type Crop = { left: number; top: number; width: number; height: number };

export type Tune = {
  degrees: number;
  filter: PhotoFilter;
  crop: Crop | null;
};

export const FILTERS: { id: PhotoFilter; label: string }[] = [
  { id: "none", label: "Sin filtro" },
  { id: "contraste", label: "Contraste" },
  { id: "invertir", label: "Invertir" },
  { id: "precinto", label: "Precinto" },
  { id: "binario", label: "Blanco y negro" },
];

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function paint(canvas: HTMLCanvasElement, visit: (data: Uint8ClampedArray, width: number, height: number) => void) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  visit(image.data, canvas.width, canvas.height);
  ctx.putImageData(image, 0, 0);
}

function grayscale(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const value = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
}

function normalise(data: Uint8ClampedArray) {
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < min) min = data[i];
    if (data[i] > max) max = data[i];
  }
  const span = Math.max(1, max - min);
  for (let i = 0; i < data.length; i += 4) {
    const value = ((data[i] - min) * 255) / span;
    data[i] = data[i + 1] = data[i + 2] = value;
  }
}

function sharpen(data: Uint8ClampedArray, width: number, height: number) {
  const source = new Uint8ClampedArray(data);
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
      data[pixel] = data[pixel + 1] = data[pixel + 2] = value;
    }
  }
}

function applyFilter(canvas: HTMLCanvasElement, filter: PhotoFilter) {
  if (filter === "none") return;
  paint(canvas, (data, width, height) => {
    if (filter === "precinto") {
      for (let i = 0; i < data.length; i += 4) {
        data[i] = data[i + 1] = data[i + 2] = data[i + 1];
        data[i + 3] = 255;
      }
      normalise(data);
      for (let i = 0; i < data.length; i += 4) {
        const value = 255 - data[i];
        data[i] = data[i + 1] = data[i + 2] = value;
      }
      sharpen(data, width, height);
      return;
    }
    grayscale(data);
    if (filter === "invertir") {
      for (let i = 0; i < data.length; i += 4) {
        const value = 255 - data[i];
        data[i] = data[i + 1] = data[i + 2] = value;
      }
    }
    if (filter === "binario") {
      const gray = new Uint8Array(width * height);
      for (let i = 0; i < gray.length; i += 1) gray[i] = data[i * 4];
      const limit = otsuThreshold(gray);
      for (let i = 0; i < gray.length; i += 1) {
        const value = gray[i] > limit ? 255 : 0;
        data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = value;
      }
      return;
    }
    normalise(data);
    if (filter === "contraste" || filter === "invertir") sharpen(data, width, height);
  });
}

export function suggestTune(bitmap: ImageBitmap): Tune {
  const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
  const canvas = canvasOf(bitmap.width * scale, bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { degrees: 0, filter: "none", crop: null };
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rgb = new Uint8Array(canvas.width * canvas.height * 3);
  let top = 0;
  let bottom = 0;
  const mid = canvas.height / 2;
  for (let i = 0, pixel = 0; i < image.data.length; i += 4, pixel += 1) {
    rgb[pixel * 3] = image.data[i];
    rgb[pixel * 3 + 1] = image.data[i + 1];
    rgb[pixel * 3 + 2] = image.data[i + 2];
    const y = Math.floor(pixel / canvas.width);
    const tone = image.data[i] * 0.299 + image.data[i + 1] * 0.587 + image.data[i + 2] * 0.114;
    if (y < mid) top += tone;
    else bottom += tone;
  }
  const seal = findSeal(rgb, canvas.width, canvas.height);
  if (seal) {
    return {
      degrees: seal.angle,
      filter: "precinto",
      crop: {
        left: seal.left / scale,
        top: seal.top / scale,
        width: seal.width / scale,
        height: seal.height / scale,
      },
    };
  }
  const topMean = top / Math.max(1, Math.ceil(canvas.height / 2) * canvas.width);
  const bottomMean = bottom / Math.max(1, Math.floor(canvas.height / 2) * canvas.width);
  if (topMean < 115 && topMean + 12 < bottomMean) return { degrees: 0, filter: "invertir", crop: null };
  return { degrees: 0, filter: "none", crop: null };
}

export function renderTune(bitmap: ImageBitmap, tune: Tune, maxSide: number): HTMLCanvasElement {
  const crop = tune.crop;
  const sourceW = crop ? crop.width : bitmap.width;
  const sourceH = crop ? crop.height : bitmap.height;
  const radians = (tune.degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const turnedW = Math.max(1, sourceW * cos + sourceH * sin);
  const turnedH = Math.max(1, sourceW * sin + sourceH * cos);
  const scale = Math.min(1, maxSide / Math.max(turnedW, turnedH));
  const canvas = canvasOf(turnedW * scale, turnedH * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(radians);
  ctx.scale(scale, scale);
  ctx.drawImage(
    bitmap,
    crop ? crop.left : 0,
    crop ? crop.top : 0,
    sourceW,
    sourceH,
    -sourceW / 2,
    -sourceH / 2,
    sourceW,
    sourceH
  );
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  applyFilter(canvas, tune.filter);
  return canvas;
}

export function canvasFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("No pude preparar la imagen."));
          return;
        }
        resolve(new File([blob], name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92
    );
  });
}
