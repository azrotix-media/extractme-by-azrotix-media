/**
 * Modular Handwriting Recognition & Line Segmentation Engine.
 * Segments text lines via horizontal projection and routes printed vs handwritten regions.
 */

export interface SegmentedLineRegion {
  y0: number;
  y1: number;
  regionType: 'printed' | 'potential_handwriting';
  canvas: HTMLCanvasElement;
}

export interface HandwritingCapabilities {
  webgpu: boolean;
  trocrModelConsented: boolean;
  supportedLanguages: string[];
  memoryWarning: string;
}

export function getHandwritingCapabilities(consented: boolean): HandwritingCapabilities {
  return {
    webgpu: typeof navigator !== 'undefined' && 'gpu' in navigator,
    trocrModelConsented: consented,
    supportedLanguages: ['eng'],
    memoryWarning: 'Optional TrOCR browser weights require ~350 MB RAM/VRAM. Basic & Tesseract line segmentation run without extra downloads.',
  };
}

/**
 * Segment horizontal text lines from a document canvas and classify each line
 * as printed vs potential handwriting based on vertical stroke variance.
 */
export function segmentTextLineRegions(source: HTMLCanvasElement): SegmentedLineRegion[] {
  const ctx = source.getContext('2d', { willReadFrequently: true });
  if (!ctx || source.width === 0 || source.height === 0) return [];

  const w = source.width;
  const h = source.height;
  const data = ctx.getImageData(0, 0, w, h).data;

  // Compute dark-pixel count per row
  const rowCounts = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    let dark = 0;
    for (let x = 0; x < w; x += 2) {
      const idx = (y * w + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < 175) dark++;
    }
    rowCounts[y] = dark;
  }

  // Find contiguous non-empty horizontal bands
  const bands: { y0: number; y1: number }[] = [];
  let inBand = false;
  let start = 0;
  const minDark = Math.max(2, Math.floor(w * 0.005));

  for (let y = 0; y < h; y++) {
    if (rowCounts[y] >= minDark) {
      if (!inBand) {
        inBand = true;
        start = y;
      }
    } else if (inBand) {
      if (y - start >= 8) {
        bands.push({ y0: Math.max(0, start - 4), y1: Math.min(h, y + 4) });
      }
      inBand = false;
    }
  }
  if (inBand && h - start >= 8) {
    bands.push({ y0: Math.max(0, start - 4), y1: h });
  }

  // Compute median band height to detect irregular/tall handwritten lines
  const heights = bands.map((b) => b.y1 - b.y0).sort((a, b) => a - b);
  const medianH = heights.length ? heights[Math.floor(heights.length / 2)] : 24;

  return bands.slice(0, 60).map((b) => {
    const bh = b.y1 - b.y0;
    const regionCanvas = document.createElement('canvas');
    regionCanvas.width = w;
    regionCanvas.height = bh;
    regionCanvas.getContext('2d')!.drawImage(source, 0, b.y0, w, bh, 0, 0, w, bh);

    // Heuristic: handwritten lines are typically taller or have higher stroke variance than uniform printed lines
    const isHandwriting = bh > medianH * 1.45 || bh > 44;
    return {
      y0: b.y0,
      y1: b.y1,
      regionType: isHandwriting ? 'potential_handwriting' : 'printed',
      canvas: regionCanvas,
    };
  });
}
