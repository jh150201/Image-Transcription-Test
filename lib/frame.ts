export type SealFrame = {
  left: number;
  top: number;
  width: number;
  height: number;
  angle: number;
};

const ANALYSIS = 280;

function isSeal(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (!delta || max < 40) return false;
  let hue = 0;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  const saturation = delta / max;
  const value = max / 255;
  return (hue < 18 || hue > 345) && saturation > 0.42 && value > 0.18 && value < 0.98;
}

function dilate(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let on = 0;
      for (let dy = -radius; dy <= radius && !on; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < width && yy < height && mask[yy * width + xx]) on = 1;
        }
      }
      out[y * width + x] = on;
    }
  }
  return out;
}

function erode(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = radius; y < height - radius; y += 1) {
    for (let x = radius; x < width - radius; x += 1) {
      let on = 1;
      for (let dy = -radius; dy <= radius && on; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (!mask[(y + dy) * width + (x + dx)]) on = 0;
        }
      }
      out[y * width + x] = on;
    }
  }
  return out;
}

function largest(mask: Uint8Array, width: number, height: number): number[] | null {
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  let best: number[] | null = null;
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index] || seen[index]) continue;
    const points: number[] = [];
    stack.push(index);
    seen[index] = 1;
    while (stack.length) {
      const point = stack.pop() as number;
      points.push(point);
      const x = point % width;
      const y = Math.floor(point / width);
      for (const next of [point - 1, point + 1, point - width, point + width]) {
        if (next < 0 || next >= mask.length || seen[next] || !mask[next]) continue;
        const nx = next % width;
        const ny = Math.floor(next / width);
        if (Math.abs(nx - x) + Math.abs(ny - y) !== 1) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (!best || points.length > best.length) best = points;
  }
  return best;
}

function levelAngle(points: number[], width: number): number {
  let bestArea = Number.POSITIVE_INFINITY;
  let best = 0;
  for (let angle = 0; angle < 180; angle += 1) {
    const radians = (angle * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const point of points) {
      const x = point % width;
      const y = Math.floor(point / width);
      const rx = cos * x + sin * y;
      const ry = -sin * x + cos * y;
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }
    const boxW = maxX - minX;
    const boxH = maxY - minY;
    const area = boxW * boxH;
    if (area < bestArea) {
      bestArea = area;
      best = boxW >= boxH ? angle : angle + 90;
    }
  }
  return best % 180;
}

export function findSeal(rgb: Uint8Array, width: number, height: number): SealFrame | null {
  if (width < 8 || height < 8) return null;
  const scale = Math.min(1, ANALYSIS / Math.max(width, height));
  const sw = Math.max(1, Math.round(width * scale));
  const sh = Math.max(1, Math.round(height * scale));
  const mask = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y += 1) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < sw; x += 1) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const index = (sy * width + sx) * 3;
      if (isSeal(rgb[index], rgb[index + 1], rgb[index + 2])) mask[y * sw + x] = 1;
    }
  }
  const body = largest(erode(dilate(mask, sw, sh, 2), sw, sh, 4), sw, sh);
  if (!body || body.length < sw * sh * 0.012) return null;
  const angle = levelAngle(body, sw);
  let minX = sw;
  let minY = sh;
  let maxX = 0;
  let maxY = 0;
  for (const point of body) {
    const x = point % sw;
    const y = Math.floor(point / sw);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const padX = Math.round((maxX - minX) * 0.16);
  const padY = Math.round((maxY - minY) * 0.16);
  minX = Math.max(0, minX - padX);
  minY = Math.max(0, minY - padY);
  maxX = Math.min(sw - 1, maxX + padX);
  maxY = Math.min(sh - 1, maxY + padY);
  const left = Math.max(0, Math.floor(minX / scale));
  const top = Math.max(0, Math.floor(minY / scale));
  const right = Math.min(width, Math.ceil((maxX + 1) / scale));
  const bottom = Math.min(height, Math.ceil((maxY + 1) / scale));
  return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top), angle };
}
