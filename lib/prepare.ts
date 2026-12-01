import sharp from "sharp";
import { otsuThreshold } from "./otsu";
import { sealBand } from "./seal-line";
import type { Prep } from "./types";

const PIXEL_LIMIT = 40_000_000;

export class ImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageError";
  }
}

export type ImageFacts = {
  oriented: Buffer;
  width: number;
  height: number;
  mean: number;
};

export async function inspectImage(input: Buffer): Promise<ImageFacts> {
  let oriented: Buffer;
  try {
    oriented = await sharp(input, {
      failOn: "error",
      limitInputPixels: PIXEL_LIMIT,
      animated: false,
      pages: 1,
    })
      .rotate()
      .removeAlpha()
      .toColourspace("srgb")
      .toBuffer();
  } catch {
    throw new ImageError("Ese archivo no es una imagen que pueda leer. Usa JPG, PNG o WebP.");
  }
  const meta = await sharp(oriented, { limitInputPixels: PIXEL_LIMIT }).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) throw new ImageError("La imagen llegó vacía.");
  if (width * height > PIXEL_LIMIT) throw new ImageError("La imagen es demasiado grande. Acércala o recórtala.");
  const stats = await sharp(oriented).greyscale().stats();
  return { oriented, width, height, mean: stats.channels[0]?.mean ?? 128 };
}

async function resizeBuffer(input: Buffer, options: { minSide: number; maxSide: number; angle?: number }): Promise<Buffer> {
  const angle = options.angle ?? 0;
  const rotated = await sharp(input, { limitInputPixels: PIXEL_LIMIT })
    .rotate(angle, { background: "#ffffff" })
    .removeAlpha()
    .toBuffer();
  const meta = await sharp(rotated, { limitInputPixels: PIXEL_LIMIT }).metadata();
  const width = meta.width ?? 1;
  const height = meta.height ?? 1;
  const long = Math.max(width, height);
  const scale = long > options.maxSide ? options.maxSide / long : long < options.minSide ? options.minSide / long : 1;
  return sharp(rotated, { limitInputPixels: PIXEL_LIMIT })
    .resize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), { fit: "fill" })
    .png()
    .toBuffer();
}

async function enhance(input: Buffer, angle: number, invert: boolean): Promise<Buffer> {
  const sized = await resizeBuffer(input, { minSide: 1400, maxSide: 2000, angle });
  let pipeline = sharp(sized).greyscale();
  if (invert) pipeline = pipeline.negate();
  return pipeline.normalise().sharpen().png().toBuffer();
}

async function binarize(input: Buffer, invert: boolean, size: { minSide: number; maxSide: number }): Promise<Buffer> {
  const sized = await resizeBuffer(input, size);
  const { data, info } = await sharp(sized).greyscale().raw().toBuffer({ resolveWithObject: true });
  const pixels = Buffer.from(data);
  if (invert) {
    for (let i = 0; i < pixels.length; i += 1) pixels[i] = 255 - pixels[i];
  }
  const threshold = otsuThreshold(pixels);
  for (let i = 0; i < pixels.length; i += 1) pixels[i] = pixels[i] > threshold ? 255 : 0;
  return sharp(pixels, { raw: { width: info.width, height: info.height, channels: 1 } }).png().toBuffer();
}

async function franjaBuffer(input: Buffer): Promise<Buffer> {
  const sized = await resizeBuffer(input, { minSide: 700, maxSide: 1200 });
  const { data, info } = await sharp(sized, { limitInputPixels: PIXEL_LIMIT }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const band = sealBand(data, info.width ?? 1, info.height ?? 1);
  if (!band) return enhance(input, 0, false);
  const cropped = await sharp(sized, { limitInputPixels: PIXEL_LIMIT })
    .extract({ left: band.left, top: band.top, width: band.width, height: band.height })
    .toBuffer();
  return sharp(cropped, { limitInputPixels: PIXEL_LIMIT })
    .resize({ height: 220, fit: "inside", withoutEnlargement: false })
    .greyscale()
    .normalise()
    .sharpen()
    .png()
    .toBuffer();
}

export async function prepareImage(input: Buffer, prep: Prep): Promise<Buffer> {
  if (prep === "contraste") return binarize(input, false, { minSide: 1600, maxSide: 2200 });
  if (prep === "oscuro-binario") return binarize(input, true, { minSide: 1600, maxSide: 2200 });
  if (prep === "numeros") return binarize(input, false, { minSide: 1800, maxSide: 2400 });
  if (prep === "giro90") return enhance(input, 90, false);
  if (prep === "giro180") return enhance(input, 180, false);
  if (prep === "giro270") return enhance(input, 270, false);
  if (prep === "giro15") return enhance(input, 15, false);
  if (prep === "giro-15") return enhance(input, -15, false);
  if (prep === "franja") return franjaBuffer(input);
  if (prep === "oscuro") return enhance(input, 0, true);
  return enhance(input, 0, false);
}
