/** Adaptive browser-side image restoration using Canvas ImageData. */

import type { DocumentQualityProfile } from './imageQuality';

export type RestorationPreset = 'contrast' | 'shadow_norm' | 'sharpen' | 'otsu_binary';

function cloneCanvas(src: HTMLCanvasElement, scale = 1): HTMLCanvasElement {
  const dst = document.createElement('canvas');
  dst.width = Math.max(1, Math.round(src.width * scale));
  dst.height = Math.max(1, Math.round(src.height * scale));
  const ctx = dst.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, dst.width, dst.height);
  return dst;
}

export function restoreCanvas(
  source: HTMLCanvasElement,
  preset: RestorationPreset,
  profile?: DocumentQualityProfile
): HTMLCanvasElement {
  const scale = profile?.isLowResolution && Math.max(source.width, source.height) < 1200 ? 1.75 : 1;
  const out = cloneCanvas(source, scale);
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  const w = out.width;
  const h = out.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const gray = new Uint8ClampedArray(w * h);
  let minV = 255;
  let maxV = 0;
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const g = Math.round(0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2]);
    gray[i] = g;
    if (g < minV) minV = g;
    if (g > maxV) maxV = g;
  }

  if (preset === 'contrast') {
    const range = Math.max(1, maxV - minV);
    for (let i = 0; i < w * h; i++) {
      const stretched = Math.min(255, Math.max(0, Math.round(((gray[i] - minV) / range) * 255)));
      const idx = i * 4;
      d[idx] = d[idx + 1] = d[idx + 2] = stretched;
    }
  } else if (preset === 'shadow_norm') {
    // Simple local background normalization using row/col block average
    const block = 24;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        let cnt = 0;
        const y0 = Math.max(0, y - block);
        const y1 = Math.min(h - 1, y + block);
        const x0 = Math.max(0, x - block);
        const x1 = Math.min(w - 1, x + block);
        for (let yy = y0; yy <= y1; yy += 6) {
          for (let xx = x0; xx <= x1; xx += 6) {
            sum += gray[yy * w + xx];
            cnt++;
          }
        }
        const bg = sum / Math.max(1, cnt);
        const norm = Math.min(255, Math.max(0, Math.round((gray[y * w + x] / Math.max(1, bg)) * 230)));
        const idx = (y * w + x) * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = norm;
      }
    }
  } else if (preset === 'sharpen') {
    const copy = new Uint8ClampedArray(gray);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const c = y * w + x;
        const val = 5 * copy[c] - copy[c - 1] - copy[c + 1] - copy[c - w] - copy[c + w];
        const clamped = Math.min(255, Math.max(0, val));
        const idx = c * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = clamped;
      }
    }
  } else if (preset === 'otsu_binary') {
    const hist = new Int32Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    const total = gray.length;
    let sumAll = 0;
    for (let t = 0; t < 256; t++) sumAll += t * hist[t];
    let sumB = 0;
    let wB = 0;
    let maxBetween = 0;
    let threshold = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sumAll - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxBetween) {
        maxBetween = between;
        threshold = t;
      }
    }
    for (let i = 0; i < gray.length; i++) {
      const bin = gray[i] >= threshold ? 255 : 0;
      const idx = i * 4;
      d[idx] = d[idx + 1] = d[idx + 2] = bin;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}
