/** Browser-side Document Quality Assessment using Canvas ImageData. */

export type RecommendedMode = 'fast' | 'smart' | 'deep' | 'handwriting';

export interface DocumentQualityProfile {
  width: number;
  height: number;
  laplacianVariance: number;
  blurSeverity: 'sharp' | 'mild_blur' | 'blurry';
  meanBrightness: number;
  contrastStd: number;
  shadowUnevenness: number;
  noiseEstimate: number;
  isLowResolution: boolean;
  hasShadowOrUnevenLighting: boolean;
  recommendedMode: RecommendedMode;
  reasons: string[];
}

export function assessCanvasQuality(canvas: HTMLCanvasElement): DocumentQualityProfile {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const width = canvas.width;
  const height = canvas.height;
  if (!ctx || width === 0 || height === 0) {
    return {
      width,
      height,
      laplacianVariance: 100,
      blurSeverity: 'sharp',
      meanBrightness: 200,
      contrastStd: 40,
      shadowUnevenness: 10,
      noiseEstimate: 5,
      isLowResolution: false,
      hasShadowOrUnevenLighting: false,
      recommendedMode: 'fast',
      reasons: [],
    };
  }

  // Downsample large canvases for fast quality estimation
  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const sw = Math.max(8, Math.round(width * scale));
  const sh = Math.max(8, Math.round(height * scale));
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext('2d', { willReadFrequently: true })!;
  tctx.drawImage(canvas, 0, 0, sw, sh);
  const data = tctx.getImageData(0, 0, sw, sh).data;

  const gray = new Float32Array(sw * sh);
  let sum = 0;
  for (let i = 0; i < sw * sh; i++) {
    const idx = i * 4;
    const g = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    gray[i] = g;
    sum += g;
  }
  const meanBrightness = sum / (sw * sh);

  let varSum = 0;
  for (let i = 0; i < gray.length; i++) {
    const d = gray[i] - meanBrightness;
    varSum += d * d;
  }
  const contrastStd = Math.sqrt(varSum / gray.length);

  // Laplacian variance (sharpness)
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const c = y * sw + x;
      const lap = 4 * gray[c] - gray[c - 1] - gray[c + 1] - gray[c - sw] - gray[c + sw];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapCount ? lapSum / lapCount : 0;
  const laplacianVariance = lapCount ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 100;

  // Quadrant brightness variance for shadow/uneven lighting detection
  const midX = Math.floor(sw / 2);
  const midY = Math.floor(sh / 2);
  const quads = [0, 0, 0, 0];
  const qCounts = [0, 0, 0, 0];
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const q = (y >= midY ? 2 : 0) + (x >= midX ? 1 : 0);
      quads[q] += gray[y * sw + x];
      qCounts[q]++;
    }
  }
  const qMeans = quads.map((s, i) => s / Math.max(1, qCounts[i]));
  const shadowUnevenness = Math.max(...qMeans) - Math.min(...qMeans);

  const isLowResolution = Math.max(width, height) < 1000;
  const hasShadowOrUnevenLighting = shadowUnevenness > 32;
  const blurSeverity: DocumentQualityProfile['blurSeverity'] =
    laplacianVariance < 60 ? 'blurry' : laplacianVariance < 160 ? 'mild_blur' : 'sharp';

  const reasons: string[] = [];
  if (isLowResolution) reasons.push('low_resolution');
  if (blurSeverity !== 'sharp') reasons.push(blurSeverity);
  if (hasShadowOrUnevenLighting) reasons.push('uneven_lighting_or_shadow');
  if (contrastStd < 28) reasons.push('low_contrast');

  let recommendedMode: RecommendedMode = 'fast';
  if (reasons.length >= 2 || blurSeverity === 'blurry' || hasShadowOrUnevenLighting) {
    recommendedMode = 'deep';
  } else if (reasons.length === 1) {
    recommendedMode = 'smart';
  }

  return {
    width,
    height,
    laplacianVariance: Math.round(laplacianVariance * 10) / 10,
    blurSeverity,
    meanBrightness: Math.round(meanBrightness * 10) / 10,
    contrastStd: Math.round(contrastStd * 10) / 10,
    shadowUnevenness: Math.round(shadowUnevenness * 10) / 10,
    noiseEstimate: Math.round(Math.sqrt(laplacianVariance) * 10) / 10,
    isLowResolution,
    hasShadowOrUnevenLighting,
    recommendedMode,
    reasons,
  };
}
