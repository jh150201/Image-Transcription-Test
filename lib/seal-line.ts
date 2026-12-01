import { otsuThreshold } from "./otsu";

export type Band = { left: number; top: number; width: number; height: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };

export function sealBand(gray: Uint8Array, width: number, height: number): Band | null {
  if (width < 40 || height < 24) return null;
  const span = Math.max(12, Math.round(width * 0.28));
  const y0 = Math.round(height * 0.12);
  const y1 = Math.round(height * 0.88);
  const x0 = Math.round(width * 0.08);
  const x1 = Math.round(width * 0.92) - span;
  if (x1 <= x0 || y1 <= y0) return null;
  let bestScore = 0;
  let bestY = 0;
  let bestX = 0;
  const stepY = height > 800 ? 2 : 1;
  const stepX = width > 800 ? 4 : 2;
  for (let y = y0; y < y1; y += stepY) {
    const row = y * width;
    for (let x = x0; x <= x1; x += stepX) {
      let flips = 0;
      let previous = gray[row + x] < 140;
      for (let i = 1; i < span; i += 1) {
        const dark = gray[row + x + i] < 140;
        if (dark !== previous) {
          flips += 1;
          previous = dark;
        }
      }
      if (flips > bestScore) {
        bestScore = flips;
        bestY = y;
        bestX = x;
      }
    }
  }
  if (bestScore < 14) return null;
  const left = Math.max(0, bestX - Math.round(width * 0.07));
  const top = Math.min(height - 16, bestY + Math.round(height * 0.13));
  const bandWidth = Math.min(width - left, Math.round(span * 1.9));
  const bandHeight = Math.min(height - top, Math.max(16, Math.round(height * 0.24)));
  if (bandWidth < 16 || bandHeight < 12) return null;
  return { left, top, width: bandWidth, height: bandHeight };
}

function glyphRuns(ink: boolean[]): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  let open = false;
  let start = 0;
  for (let x = 0; x <= ink.length; x += 1) {
    if (ink[x] && !open) {
      open = true;
      start = x;
    }
    if ((!ink[x] || x === ink.length) && open) {
      open = false;
      if (x - start > 8) runs.push([start, x]);
    }
  }
  return runs;
}

function topFraction(bin: Uint8Array, width: number, height: number, start: number, end: number): number {
  let minY = height;
  let maxY = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = start; x < end; x += 1) {
      if (!bin[y * width + x]) continue;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const glyphHeight = maxY - minY + 1;
  const glyphWidth = Math.max(1, end - start);
  if (glyphHeight < 4) return 1;
  let columns = 0;
  const limit = minY + glyphHeight * 0.28;
  for (let x = start; x < end; x += 1) {
    for (let y = minY; y < limit; y += 1) {
      if (bin[y * width + x]) {
        columns += 1;
        break;
      }
    }
  }
  return columns / glyphWidth;
}

export function repairSealDigits(text: string, gray: Uint8Array, width: number, height: number, box?: Box): string {
  const prefixed = text.match(/[05SsCc]\d{6}/)?.[0] ?? "";
  const digits = text.match(/\d{6,8}/)?.[0] ?? "";
  const source = prefixed || digits;
  if (!source) return text;
  const body = source.replace(/\D/g, "");
  if (!box || source.length !== 7 || !/^[05SsCc]/.test(source)) return digits || text;
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(box.x0)));
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(box.y0)));
  const x1 = Math.max(x0 + 1, Math.min(width, Math.ceil(box.x1)));
  const y1 = Math.max(y0 + 1, Math.min(height, Math.ceil(box.y1)));
  const cropW = x1 - x0;
  const cropH = y1 - y0;
  const crop = new Uint8Array(cropW * cropH);
  for (let y = 0; y < cropH; y += 1) {
    for (let x = 0; x < cropW; x += 1) crop[y * cropW + x] = gray[(y + y0) * width + (x + x0)];
  }
  const limit = otsuThreshold(crop);
  const bin = new Uint8Array(crop.length);
  for (let i = 0; i < crop.length; i += 1) bin[i] = crop[i] <= limit ? 1 : 0;
  const columns: number[] = [];
  for (let x = 0; x < cropW; x += 1) {
    let count = 0;
    for (let y = 0; y < cropH; y += 1) count += bin[y * cropW + x];
    columns.push(count);
  }
  const runs = glyphRuns(columns.map((count) => count > cropH * 0.08));
  const rest = /\d/.test(source[0]) ? body.slice(1) : body;
  if (runs.length !== 7) return body.length >= 6 ? body : digits || text;
  if (topFraction(bin, cropW, cropH, runs[0][0], runs[0][1]) < 0.55) return `6${rest}`;
  return body.length >= 6 ? body : digits || text;
}
