import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';
import * as XLSX from 'xlsx';
import type { SchemaFieldDef } from '../types';
import { extractWithLocalOllama, type ProcessingMode } from './aiProviders';
import { assessCanvasQuality, type DocumentQualityProfile } from './imageQuality';
import { restoreCanvas, type RestorationPreset } from './imageRestoration';
import { applyContextAwareOcrCorrection, scoreOcrPass } from './ocrCorrection';
import { segmentTextLineRegions } from './handwritingEngine';
import { getMultilingualAliases, normalizeDevanagariNumerals, normalizeMultilingualLabel } from './multilingual';
import { getLearnedAliasesForField } from './localTraining';

export type OcrStrategy = 'fast' | 'smart' | 'deep' | 'handwriting';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface SpatialLine {
  text: string;
  columns: string[];
  x: number;
  y: number;
}

export interface BrowserPage {
  pageNumber: number;
  text: string;
  lines: SpatialLine[];
  previewDataUrl?: string;
  enhancedDataUrl?: string;
  quality?: DocumentQualityProfile;
  ocrPassUsed?: string;
  handwritingLinesCount?: number;
  engine: 'direct_text' | 'tesseract_js';
  meanConfidence: number;
}

export interface BrowserDocument {
  id: string;
  filename: string;
  relativePath?: string;
  category?: string;
  extension: string;
  sizeBytes: number;
  sha256: string;
  isDuplicate: boolean;
  pages: BrowserPage[];
  combinedText: string;
}

export interface BrowserExtractedCell {
  value: string | null;
  originalValue: string | null;
  correctionNote?: string;
  isEdited: boolean;
  confidence: number | null;
  method: string;
  matchedAlias?: string | null;
  rawSourceText: string | null;
  pageNumber: number;
  reviewStatus: 'verified' | 'review_suggested' | 'manual_review_required' | 'not_present' | 'approved';
}

export interface BrowserExtractedRow {
  rowId: string;
  documentId: string;
  filename: string;
  reviewStatus: 'pending' | 'approved' | 'needs_review';
  processingMs: number;
  cells: Record<string, BrowserExtractedCell>;
}

const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

export function sanitizeSpreadsheetValue(val: string | null | undefined): string {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (FORMULA_PREFIXES.some((p) => s.startsWith(p))) {
    return `'${s}`;
  }
  return s;
}

export async function sha256File(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function reconstructLinesFromPdfItems(items: any[]): SpatialLine[] {
  const positioned = items
    .filter((it) => 'str' in it && String(it.str).trim().length > 0 && Array.isArray(it.transform))
    .map((it) => ({
      str: String(it.str),
      x: Number(it.transform[4] || 0),
      y: Number(it.transform[5] || 0),
      w: Number(it.width || String(it.str).length * 5),
    }));

  if (!positioned.length) return [];

  // PDF Y-axis increases upwards, so sort descending by Y
  positioned.sort((a, b) => b.y - a.y || a.x - b.x);

  const rawLines: typeof positioned[] = [];
  for (const item of positioned) {
    if (!rawLines.length) {
      rawLines.push([item]);
      continue;
    }
    const lastY = rawLines[rawLines.length - 1][0].y;
    if (Math.abs(item.y - lastY) <= 4.0) {
      rawLines[rawLines.length - 1].push(item);
    } else {
      rawLines.push([item]);
    }
  }

  return rawLines.map((lineItems) => {
    lineItems.sort((a, b) => a.x - b.x);
    let fullText = '';
    const columns: string[] = [];
    let curCol = '';

    for (let i = 0; i < lineItems.length; i++) {
      const it = lineItems[i];
      if (i === 0) {
        fullText = it.str.trim();
        curCol = it.str.trim();
        continue;
      }
      const prev = lineItems[i - 1];
      const gap = it.x - (prev.x + prev.w);
      const avgChar = Math.max(4, prev.w / Math.max(1, prev.str.length));
      if (gap > avgChar * 1.9) {
        if (curCol.trim()) columns.push(curCol.trim());
        curCol = it.str.trim();
        fullText += '    ' + it.str.trim();
      } else {
        const sep = gap > avgChar * 0.4 ? ' ' : '';
        curCol += sep + it.str.trim();
        fullText += sep + it.str.trim();
      }
    }
    if (curCol.trim()) columns.push(curCol.trim());

    return {
      text: fullText.trim(),
      columns: columns.length > 1 ? columns : [fullText.trim()],
      x: Math.round(lineItems[0].x),
      y: Math.round(lineItems[0].y),
    };
  });
}

export function reconstructLinesFromText(text: string): SpatialLine[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const cols = line
        .split(/\s{3,}|\t+|\|/)
        .map((c) => c.trim())
        .filter(Boolean);
      return {
        text: line,
        columns: cols.length > 1 ? cols : [line],
        x: 0,
        y: idx * 20,
      };
    });
}

/**
 * Split a line containing one or more `Label : Value` pairs into clean pairs
 * without letting subsequent labels bleed into the previous value.
 */
export function extractMultiKvPairs(line: string): Array<{ label: string; value: string }> {
  const re = /(?:^|\s)([A-Za-z\u0900-\u097F][A-Za-z0-9\u0900-\u097F\s./'&()-]{1,38}?)\s*[:=]\s*/g;
  const matches: Array<{ label: string; start: number; valStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const rawLabel = m[1].trim();
    if (/^(https?|ftp|note|ese|ia|ca|ufm|ab|na)$/i.test(rawLabel)) continue;
    matches.push({ label: rawLabel, start: m.index, valStart: m.index + m[0].length });
  }
  if (!matches.length) return [];

  const pairs: Array<{ label: string; value: string }> = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const end = i + 1 < matches.length ? matches[i + 1].start : line.length;
    const val = line.slice(cur.valStart, end).trim();
    if (cur.label && val) {
      pairs.push({ label: cur.label, value: val });
    }
  }
  return pairs;
}

/**
 * Extract total/final value from horizontal summary matrix rows such as:
 * "Marks Obt. 483 483 562 536 585 664 367 306 3986" -> ("Marks Obt.", "3986")
 */
export function extractMatrixRowPairs(line: string): Array<{ label: string; value: string }> {
  const m = line.match(/^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F.\s]{2,28}?)\s+((?:\d+(?:\.\d+)?\s+){3,}\d+(?:\.\d+)?)$/);
  if (!m) return [];
  const label = m[1].trim();
  const nums = m[2].trim().split(/\s+/);
  const lastVal = nums[nums.length - 1];
  if (!label || !lastVal) return [];
  return [{ label, value: lastVal }];
}

/**
 * Detect repeating structured table rows (e.g., university grade card subjects or multi-column line items).
 */
export function extractRepeatingTableRows(doc: BrowserDocument): {
  headers: string[];
  rows: Array<Record<string, string>>;
} {
  const subjectRows: Array<Record<string, string>> = [];
  const subjectRe =
    /^([A-Z0-9]{4,12})\s+(.+?)\s+(\d{2,3})\s+(\d{1,3})\s+(\d{1,3}\^?)\s+(\d{1,3})\s+(\d+(?:\.\d+)?)\s+([A-Z][+-]?|P|F)\s+([A-Z]{3}\/\d{4})$/i;

  for (const page of doc.pages) {
    const lines = page.lines?.length ? page.lines : reconstructLinesFromText(page.text);
    for (const l of lines) {
      const m = l.text.match(subjectRe);
      if (m) {
        subjectRows.push({
          Document: doc.filename,
          Page: String(page.pageNumber),
          'Subject Code': m[1],
          'Subject Name': m[2].trim(),
          FM: m[3],
          IA: m[4],
          ESE: m[5],
          MO: m[6],
          Credit: m[7],
          Grade: m[8],
          'Exam Held': m[9],
        });
      }
    }
  }

  if (subjectRows.length > 0) {
    return {
      headers: ['Document', 'Page', 'Subject Code', 'Subject Name', 'FM', 'IA', 'ESE', 'MO', 'Credit', 'Grade', 'Exam Held'],
      rows: subjectRows,
    };
  }

  return { headers: [], rows: [] };
}

/**
 * Extract repeated per-semester metrics (e.g. "Semester: 03 ... SGPA: 8.76 ... CGPA: 7.41")
 * and overall final CGPA so multi-semester grade cards yield separate editable columns.
 */
export function extractSemesterMetrics(doc: BrowserDocument): {
  semSgpa: Array<{ sem: string; sgpa: string; cgpa?: string }>;
  finalCgpa: string | null;
} {
  const semSgpa: Array<{ sem: string; sgpa: string; cgpa?: string }> = [];
  const seenSem = new Set<string>();
  let finalCgpa: string | null = null;

  for (const page of doc.pages) {
    const lines = page.lines?.length ? page.lines : reconstructLinesFromText(page.text);
    for (const l of lines) {
      const semMatch = l.text.match(/Semester\s*[:\-]?\s*(\d{1,2}|[IVX]{1,4})\b/i);
      const sgpaMatch = l.text.match(/\bSGPA\s*[:\-]?\s*(\d+(?:\.\d+)?)/i);
      const cgpaMatch = l.text.match(/\bCGPA\s*[:\-]?\s*(\d+(?:\.\d+)?)/i);
      if (cgpaMatch) {
        finalCgpa = cgpaMatch[1];
      }
      if (semMatch && sgpaMatch) {
        const sem = semMatch[1].padStart(2, '0');
        if (!seenSem.has(sem)) {
          seenSem.add(sem);
          semSgpa.push({ sem, sgpa: sgpaMatch[1], cgpa: cgpaMatch?.[1] });
        }
      }
    }
    // Also check standalone "CGPA\n7.89" at bottom summary table
    const verticalCgpa = page.text.match(/\bCGPA\s*\n\s*(\d+\.\d{1,2})\b/i);
    if (verticalCgpa) {
      finalCgpa = verticalCgpa[1];
    }
  }

  return { semSgpa, finalCgpa };
}

/**
 * Convert a parsed document's spatial lines into a 2D editable spreadsheet grid
 * preserving the original document's row-by-row, column-by-column layout.
 */
export function buildExactLayoutGrid(doc: BrowserDocument): string[][] {
  const rawRows: string[][] = [];
  const subjectRe =
    /^([A-Z0-9]{4,12})\s+(.+?)\s+(\d{2,3})\s+(\d{1,3})\s+(\d{1,3}\^?)\s+(\d{1,3})\s+(\d+(?:\.\d+)?)\s+([A-Z][+-]?|P|F)\s+([A-Z]{3}\/\d{4})$/i;

  for (const page of doc.pages) {
    if (doc.pages.length > 1) {
      rawRows.push([`--- Page ${page.pageNumber} ---`]);
    }
    const lines = page.lines?.length ? page.lines : reconstructLinesFromText(page.text);
    for (const l of lines) {
      const text = l.text.trim();
      if (!text) continue;

      // 1. Subject/line-item table row -> split every mark/credit/grade into its own editable cell
      const subj = text.match(subjectRe);
      if (subj) {
        rawRows.push([subj[1], subj[2].trim(), subj[3], subj[4], subj[5], subj[6], subj[7], subj[8], subj[9]]);
        continue;
      }

      // 2. Summary matrix row -> split row label and each semester value into separate cells
      const matrix = text.match(
        /^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F.\s]{2,28}?)\s+((?:\d+(?:\.\d+)?\s+){3,}\d+(?:\.\d+)?)$/
      );
      if (matrix) {
        rawRows.push([matrix[1].trim(), ...matrix[2].trim().split(/\s+/)]);
        continue;
      }

      // 3. Multi-KV line -> separate [Label, Value, Label2, Value2...] cells
      const kvs = extractMultiKvPairs(text);
      if (kvs.length >= 2) {
        const row: string[] = [];
        for (const kv of kvs) {
          row.push(kv.label, kv.value);
        }
        rawRows.push(row);
        continue;
      }

      // 4. Spatial columns from PDF.js / OCR
      if (l.columns.length > 1) {
        rawRows.push(l.columns.map((c) => c.trim()).filter(Boolean));
      } else {
        rawRows.push([text]);
      }
    }
  }

  const maxCols = rawRows.reduce((m, r) => Math.max(m, r.length), 1);
  return rawRows.map((r) => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push('');
    return padded;
  });
}

/**
 * Detect carry-over (^), fail (F), absent (AB), cancelled (CA), or UFM markers in a document.
 */
export function detectDocumentFlags(doc: BrowserDocument): {
  carryOverCount: number;
  failCount: number;
  absentCount: number;
  summary: string;
} {
  let carryOverCount = 0;
  let failCount = 0;
  let absentCount = 0;
  const notedItems: string[] = [];

  for (const page of doc.pages) {
    const lines = page.lines?.length ? page.lines : reconstructLinesFromText(page.text);
    for (const l of lines) {
      const text = l.text.trim();
      if (!text || /^NOTE:/i.test(text)) continue;
      if (/\b\d{1,3}\^/.test(text)) {
        carryOverCount += 1;
        const code = text.match(/^([A-Z0-9]{4,12})\b/);
        if (code) notedItems.push(`${code[1]}(^)`);
      }
      if (/\sF\s+[A-Z]{3}\/\d{4}$/i.test(text)) {
        failCount += 1;
        const code = text.match(/^([A-Z0-9]{4,12})\b/);
        if (code) notedItems.push(`${code[1]}(F)`);
      }
      if (/\sAB\s+[A-Z]{3}\/\d{4}$/i.test(text)) {
        absentCount += 1;
        const code = text.match(/^([A-Z0-9]{4,12})\b/);
        if (code) notedItems.push(`${code[1]}(AB)`);
      }
    }
  }

  const parts: string[] = [];
  if (carryOverCount > 0) parts.push(`${carryOverCount} Carry-Over (^)`);
  if (failCount > 0) parts.push(`${failCount} Fail`);
  if (absentCount > 0) parts.push(`${absentCount} Absent`);
  const summary =
    parts.length > 0
      ? `${parts.join(', ')}${notedItems.length ? `: ${notedItems.slice(0, 6).join(', ')}` : ''}`
      : 'Clean';

  return { carryOverCount, failCount, absentCount, summary };
}

async function ocrCanvasOrImage(source: string | HTMLCanvasElement, lang = 'eng'): Promise<{ text: string; confidence: number }> {
  const worker = await createWorker(lang);
  try {
    const { data } = await worker.recognize(source);
    return {
      text: (data.text || '').trim(),
      confidence: Math.round(data.confidence || 75),
    };
  } finally {
    await worker.terminate();
  }
}

async function runAdaptiveOcrOnCanvas(
  canvas: HTMLCanvasElement,
  lang: string,
  strategy: OcrStrategy
): Promise<{
  text: string;
  confidence: number;
  quality: DocumentQualityProfile;
  enhancedDataUrl?: string;
  passUsed: string;
  handwritingLinesCount?: number;
}> {
  const quality = assessCanvasQuality(canvas);
  const effective = strategy === 'smart' && quality.recommendedMode !== 'fast' ? quality.recommendedMode : strategy;

  if (effective === 'handwriting') {
    const regions = segmentTextLineRegions(canvas);
    const hwCount = regions.filter((r) => r.regionType === 'potential_handwriting').length;
    if (regions.length > 0 && regions.length <= 45) {
      const worker = await createWorker(lang);
      try {
        const lineTexts: string[] = [];
        const confs: number[] = [];
        for (const reg of regions) {
          const restored = restoreCanvas(reg.canvas, 'contrast', quality);
          const { data } = await worker.recognize(restored);
          const t = (data.text || '').trim();
          if (t) {
            lineTexts.push(t);
            confs.push(data.confidence || 70);
          }
        }
        const meanConf = confs.length ? Math.round(confs.reduce((a, b) => a + b, 0) / confs.length) : 65;
        return {
          text: lineTexts.join('\n'),
          confidence: meanConf,
          quality,
          enhancedDataUrl: restoreCanvas(canvas, 'contrast', quality).toDataURL('image/png'),
          passUsed: `handwriting_segmented (${regions.length} lines)`,
          handwritingLinesCount: hwCount,
        };
      } finally {
        await worker.terminate();
      }
    }
  }

  // Pass 1: Original canvas
  const base = await ocrCanvasOrImage(canvas, lang);
  let bestText = base.text;
  let bestConf = base.confidence;
  let bestScore = scoreOcrPass(base.text, base.confidence);
  let passUsed = 'original';
  let enhancedDataUrl: string | undefined;

  // Multi-pass restoration only when needed
  if (effective !== 'fast' && (bestConf < 78 || bestText.length < 25)) {
    const presets: RestorationPreset[] = [];
    if (quality.hasShadowOrUnevenLighting) presets.push('shadow_norm');
    presets.push('contrast');
    if (quality.blurSeverity !== 'sharp' || effective === 'deep') presets.push('sharpen');
    if (effective === 'deep') presets.push('otsu_binary');

    for (const preset of presets) {
      const restored = restoreCanvas(canvas, preset, quality);
      const res = await ocrCanvasOrImage(restored, lang);
      const sc = scoreOcrPass(res.text, res.confidence);
      if (sc > bestScore) {
        bestScore = sc;
        bestText = res.text;
        bestConf = res.confidence;
        passUsed = preset;
        enhancedDataUrl = restored.toDataURL('image/png');
      }
    }
  }

  return { text: bestText, confidence: bestConf, quality, enhancedDataUrl, passUsed };
}

export async function parseBrowserDocument(
  file: File,
  existingHashes: Set<string>,
  ocrLang = 'eng',
  onProgress?: (msg: string) => void,
  ocrStrategy: OcrStrategy = 'smart'
): Promise<BrowserDocument> {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const sha256 = await sha256File(file);
  const isDuplicate = existingHashes.has(sha256);
  const pages: BrowserPage[] = [];

  if (ext === 'pdf') {
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(`Reading ${file.name} (page ${i}/${pdf.numPages})...`);
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const lines = reconstructLinesFromPdfItems(textContent.items as any[]);
      const rawText = lines.map((l) => l.text).join('\n').trim();

      const viewport = page.getViewport({ scale: 1.4 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport }).promise;
      }
      const previewDataUrl = canvas.toDataURL('image/png');

      if (rawText.length >= 20) {
        pages.push({
          pageNumber: i,
          text: rawText,
          lines,
          previewDataUrl,
          engine: 'direct_text',
          meanConfidence: 99,
        });
      } else {
        onProgress?.(`Running adaptive OCR on ${file.name} (page ${i}/${pdf.numPages})...`);
        const ocr = await runAdaptiveOcrOnCanvas(canvas, ocrLang, ocrStrategy);
        pages.push({
          pageNumber: i,
          text: ocr.text,
          lines: reconstructLinesFromText(ocr.text),
          previewDataUrl,
          enhancedDataUrl: ocr.enhancedDataUrl,
          quality: ocr.quality,
          ocrPassUsed: ocr.passUsed,
          handwritingLinesCount: ocr.handwritingLinesCount,
          engine: 'tesseract_js',
          meanConfidence: ocr.confidence,
        });
      }
    }
  } else if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) {
    onProgress?.(`Assessing quality & running adaptive OCR on ${file.name}...`);
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
    const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = dataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = imgEl.naturalWidth || imgEl.width;
    canvas.height = imgEl.naturalHeight || imgEl.height;
    canvas.getContext('2d')!.drawImage(imgEl, 0, 0);

    const ocr = await runAdaptiveOcrOnCanvas(canvas, ocrLang, ocrStrategy);
    pages.push({
      pageNumber: 1,
      text: ocr.text,
      lines: reconstructLinesFromText(ocr.text),
      previewDataUrl: dataUrl,
      enhancedDataUrl: ocr.enhancedDataUrl,
      quality: ocr.quality,
      ocrPassUsed: ocr.passUsed,
      handwritingLinesCount: ocr.handwritingLinesCount,
      engine: 'tesseract_js',
      meanConfidence: ocr.confidence,
    });
  } else if (ext === 'docx') {
    onProgress?.(`Extracting DOCX text from ${file.name}...`);
    const buf = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer: buf });
    const txt = res.value.trim();
    pages.push({
      pageNumber: 1,
      text: txt,
      lines: reconstructLinesFromText(txt),
      engine: 'direct_text',
      meanConfidence: 99,
    });
  } else {
    const txt = (await file.text()).trim();
    pages.push({
      pageNumber: 1,
      text: txt,
      lines: reconstructLinesFromText(txt),
      engine: 'direct_text',
      meanConfidence: 99,
    });
  }

  return {
    id: crypto.randomUUID(),
    filename: file.name,
    relativePath: (file as any).webkitRelativePath || (file as any)._relativePath || file.name,
    extension: ext,
    sizeBytes: file.size,
    sha256,
    isDuplicate,
    pages,
    combinedText: pages.map((p) => p.text).join('\n\n'),
  };
}

const ABBREV_MAP: Record<string, string> = {
  reg: 'registration',
  enrol: 'enrollment',
  enrolment: 'enrollment',
  inv: 'invoice',
  no: 'number',
  num: 'number',
  id: 'identifier',
  dob: 'date of birth',
  mob: 'mobile',
  tel: 'telephone',
  amt: 'amount',
  pct: 'percentage',
  qty: 'quantity',
  cert: 'certificate',
  dept: 'department',
  addr: 'address',
  sem: 'semester',
};

const ALIAS_GROUPS: string[][] = [
  ['registration number', 'registration identifier', 'enrollment number', 'roll number', 'registration no', 'reg no'],
  ['student name', 'candidate name', 'applicant name', 'recipient name', 'person name', 'full name', 'name'],
  ['vendor name', 'supplier name', 'merchant name', 'company name', 'billed by', 'supplier'],
  ['invoice number', 'invoice identifier', 'bill number', 'inv no', 'invoice no'],
  ['phone number', 'mobile number', 'telephone number', 'contact number', 'mobile', 'phone'],
  ['total amount', 'grand total', 'amount due', 'total payable', 'order total', 'total paid'],
  ['obtained marks', 'marks obtained', 'secured marks', 'total obtained'],
  ['total marks', 'maximum marks', 'max marks'],
];

function normalizeLabel(s: string): string {
  return normalizeMultilingualLabel(s);
}

function expandAbbrev(s: string): string {
  return normalizeLabel(s)
    .split(' ')
    .filter(Boolean)
    .map((t) => ABBREV_MAP[t] || t)
    .join(' ');
}

function tokenSimilarity(a: string, b: string): number {
  const s1 = normalizeLabel(a);
  const s2 = normalizeLabel(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 100;
  const w1 = new Set(s1.split(' '));
  const w2 = new Set(s2.split(' '));
  const inter = [...w1].filter((w) => w2.has(w)).length;
  const union = new Set([...w1, ...w2]).size;
  return union ? Math.round((inter / union) * 100) : 0;
}

function matchLabelScore(candidate: string, targets: string[]): { score: number; stage: string; alias: string } {
  const expandedTargets = Array.from(new Set(targets.flatMap((t) => [t, ...getMultilingualAliases(t)])));
  const candNorm = normalizeMultilingualLabel(candidate);
  const candExp = expandAbbrev(candidate);

  for (const t of expandedTargets) {
    if (candidate.trim().toLowerCase() === t.trim().toLowerCase()) return { score: 100, stage: 'exact', alias: t };
  }
  for (const t of expandedTargets) {
    if (candNorm && candNorm === normalizeMultilingualLabel(t)) return { score: 97, stage: 'cross_lang_or_norm', alias: t };
  }
  for (const t of expandedTargets) {
    if (candExp && candExp === expandAbbrev(t)) return { score: 94, stage: 'abbreviation', alias: t };
  }
  for (const t of expandedTargets) {
    const tExp = expandAbbrev(t);
    if (ALIAS_GROUPS.some((g) => g.includes(candExp) && g.includes(tExp))) {
      return { score: 92, stage: 'alias', alias: t };
    }
  }
  let best = 0;
  let bestT = '';
  for (const t of expandedTargets) {
    const r = Math.max(tokenSimilarity(candNorm, t), tokenSimilarity(candExp, expandAbbrev(t)));
    if (r > best) {
      best = r;
      bestT = t;
    }
  }
  if (best >= 76) return { score: best, stage: 'fuzzy', alias: bestT };
  return { score: 0, stage: 'none', alias: '' };
}

const TYPE_REGEX: Record<string, RegExp> = {
  email: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
  phone: /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}/,
  date: /\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/i,
  percentage: /-?\d+(?:\.\d+)?\s*%/,
  integer: /-?\d+/,
  decimal: /-?\d+(?:\.\d+)?/,
  currency: /(?:[$€£₹]|USD|INR|EUR|GBP)?\s*-?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?/,
};

function contextualSentenceExtract(field: SchemaFieldDef, pages: BrowserPage[]): BrowserExtractedCell | null {
  const keyNorm = expandAbbrev(`${field.name} ${field.key || ''}`);
  for (const page of pages) {
    const m = page.text.match(
      /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\s+(?:completed|earned|graduated\s+with|received)\s+(?:his|her|their|a)?\s*(Bachelor[^,\n.]+|Master[^,\n.]+|B\.?Tech|M\.?Tech|B\.?Sc|M\.?Sc|Ph\.?D|MBA|B\.?A|M\.?A)\s+(?:in\s+([A-Za-z\s&]+?))?(?:\s+in\s+(\d{4}))?(?:[.,\n]|$)/
    );
    if (m) {
      const [, person, degree, spec, yr] = m;
      if (['name', 'person', 'student', 'candidate'].some((k) => keyNorm.includes(k)) && person) {
        return { value: person.trim(), originalValue: person.trim(), isEdited: false, confidence: 85, method: 'contextual_ner', matchedAlias: 'sentence_subject', rawSourceText: m[0].slice(0, 240), pageNumber: page.pageNumber, reviewStatus: 'review_suggested' };
      }
      if (keyNorm.includes('degree') && degree) {
        return { value: degree.trim(), originalValue: degree.trim(), isEdited: false, confidence: 86, method: 'contextual_ner', matchedAlias: 'degree_phrase', rawSourceText: m[0].slice(0, 240), pageNumber: page.pageNumber, reviewStatus: 'review_suggested' };
      }
      if (['special', 'major', 'branch', 'subject'].some((k) => keyNorm.includes(k)) && spec) {
        return { value: spec.trim(), originalValue: spec.trim(), isEdited: false, confidence: 84, method: 'contextual_ner', matchedAlias: 'specialization_phrase', rawSourceText: m[0].slice(0, 240), pageNumber: page.pageNumber, reviewStatus: 'review_suggested' };
      }
      if (['year', 'completion', 'graduat'].some((k) => keyNorm.includes(k)) && yr) {
        return { value: yr.trim(), originalValue: yr.trim(), isEdited: false, confidence: 88, method: 'contextual_ner', matchedAlias: 'completion_year', rawSourceText: m[0].slice(0, 240), pageNumber: page.pageNumber, reviewStatus: 'review_suggested' };
      }
    }
  }
  return null;
}

export async function extractDocumentInBrowser(
  doc: BrowserDocument,
  fields: SchemaFieldDef[],
  mode: ProcessingMode,
  ollamaUrl = 'http://127.0.0.1:11434',
  ollamaModel = 'qwen2.5:1.5b'
): Promise<BrowserExtractedRow> {
  const t0 = performance.now();
  const cells: Record<string, BrowserExtractedCell> = {};
  const missingFields: SchemaFieldDef[] = [];

  for (const f of fields) {
    const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const learnedAliases = getLearnedAliasesForField(key, f.name);
    const targets = Array.from(new Set([f.name, ...(f.alternative_labels || []), ...learnedAliases]));
    let best: BrowserExtractedCell | null = null;

    // 0. Per-semester SGPA / Final CGPA fast-path for multi-semester grade cards
    const semTarget = f.name.match(/^Sem(?:ester)?\s*(\d{1,2})\s*SGPA$/i);
    if (semTarget) {
      const wantSem = semTarget[1].padStart(2, '0');
      const { semSgpa } = extractSemesterMetrics(doc);
      const hit = semSgpa.find((s) => s.sem === wantSem);
      if (hit) {
        cells[key] = {
          value: hit.sgpa,
          originalValue: hit.sgpa,
          isEdited: false,
          confidence: 98,
          method: 'semester_sgpa_parser',
          matchedAlias: `Semester ${hit.sem} SGPA`,
          rawSourceText: `Semester: ${hit.sem} | SGPA: ${hit.sgpa}`,
          pageNumber: 1,
          reviewStatus: 'verified',
        };
        continue;
      }
    }
    if (/^(final\s+)?cgpa$/i.test(f.name.trim())) {
      const { finalCgpa } = extractSemesterMetrics(doc);
      if (finalCgpa) {
        cells[key] = {
          value: finalCgpa,
          originalValue: finalCgpa,
          isEdited: false,
          confidence: 97,
          method: 'final_cgpa_parser',
          matchedAlias: 'Final CGPA',
          rawSourceText: `CGPA: ${finalCgpa}`,
          pageNumber: doc.pages.length,
          reviewStatus: 'verified',
        };
        continue;
      }
    }

    for (const page of doc.pages) {
      const lines = page.lines?.length ? page.lines : reconstructLinesFromText(page.text);

      for (let i = 0; i < lines.length; i++) {
        const lineObj = lines[i];
        const line = lineObj.text;

        // 1. Multi-KV Punctuation Extraction (handles 1 or more "Label: Value" pairs on the same line)
        const kvPairs = extractMultiKvPairs(line);
        for (const pair of kvPairs) {
          const m = matchLabelScore(pair.label, targets);
          if (m.score >= 76 && pair.value) {
            const conf = Math.min(99, Math.round(m.score * 0.6 + page.meanConfidence * 0.4));
            if (!best || conf > (best.confidence || 0)) {
              best = {
                value: pair.value,
                originalValue: pair.value,
                isEdited: false,
                confidence: conf,
                method: m.stage,
                matchedAlias: m.alias,
                rawSourceText: `${pair.label}: ${pair.value}`.slice(0, 300),
                pageNumber: page.pageNumber,
                reviewStatus: conf >= 90 ? 'verified' : conf >= 70 ? 'review_suggested' : 'manual_review_required',
              };
            }
          }
        }

        // 1b. Summary Matrix Row Extraction (e.g., "Marks Obt. 483 ... 3986")
        const matrixPairs = extractMatrixRowPairs(line);
        for (const pair of matrixPairs) {
          const m = matchLabelScore(pair.label, targets);
          if (m.score >= 76 && pair.value) {
            const conf = Math.min(96, Math.round(m.score * 0.58 + page.meanConfidence * 0.38));
            if (!best || conf > (best.confidence || 0)) {
              best = {
                value: pair.value,
                originalValue: pair.value,
                isEdited: false,
                confidence: conf,
                method: `matrix_${m.stage}`,
                matchedAlias: m.alias,
                rawSourceText: line.slice(0, 300),
                pageNumber: page.pageNumber,
                reviewStatus: conf >= 90 ? 'verified' : conf >= 70 ? 'review_suggested' : 'manual_review_required',
              };
            }
          }
        }

        // 2. Spatial Column KV (Label    Value without colon)
        if (lineObj.columns.length >= 2) {
          for (let c = 0; c < lineObj.columns.length - 1; c++) {
            const leftCol = lineObj.columns[c].replace(/[:-]+$/, '').trim();
            const rightCol = lineObj.columns[c + 1].trim();
            const m = matchLabelScore(leftCol, targets);
            if (m.score >= 78 && rightCol) {
              const conf = Math.min(97, Math.round(m.score * 0.58 + page.meanConfidence * 0.4));
              if (!best || conf > (best.confidence || 0)) {
                best = {
                  value: rightCol,
                  originalValue: rightCol,
                  isEdited: false,
                  confidence: conf,
                  method: `spatial_${m.stage}`,
                  matchedAlias: m.alias,
                  rawSourceText: `${leftCol} | ${rightCol}`.slice(0, 300),
                  pageNumber: page.pageNumber,
                  reviewStatus: conf >= 90 ? 'verified' : conf >= 70 ? 'review_suggested' : 'manual_review_required',
                };
              }
            }
          }
        }

        // 3. Vertical Label-Above-Value
        if (i + 1 < lines.length && !line.includes(':')) {
          const m = matchLabelScore(line.replace(/:$/, ''), targets);
          const nextVal = lines[i + 1].text.trim();
          if (m.score >= 85 && nextVal && nextVal.length < 100 && !nextVal.slice(0, 25).includes(':')) {
            const conf = Math.min(93, Math.round(m.score * 0.52 + page.meanConfidence * 0.43));
            if (!best || conf > (best.confidence || 0)) {
              best = {
                value: nextVal,
                originalValue: nextVal,
                isEdited: false,
                confidence: conf,
                method: `vertical_${m.stage}`,
                matchedAlias: m.alias,
                rawSourceText: `${line} -> ${nextVal}`.slice(0, 300),
                pageNumber: page.pageNumber,
                reviewStatus: conf >= 90 ? 'verified' : 'review_suggested',
              };
            }
          }
        }
      }

      if (!best && (f.data_type === 'email' || f.data_type === 'phone' || f.data_type === 'percentage')) {
        const m = page.text.match(TYPE_REGEX[f.data_type]);
        if (m) {
          best = {
            value: m[0],
            originalValue: m[0],
            isEdited: false,
            confidence: 90,
            method: 'regex',
            matchedAlias: f.data_type,
            rawSourceText: m[0],
            pageNumber: page.pageNumber,
            reviewStatus: 'verified',
          };
        }
      }
    }

    if (!best) {
      best = contextualSentenceExtract(f, doc.pages);
    }

    if (best) {
      if (best.value) {
        const corr = applyContextAwareOcrCorrection(best.value, f.data_type);
        if (corr.wasModified || corr.requiresVerification) {
          best.originalValue = corr.originalValue;
          best.value = corr.correctedValue;
          best.correctionNote = corr.correctionNote;
          if (corr.requiresVerification && best.reviewStatus === 'verified') {
            best.reviewStatus = 'review_suggested';
          }
        }
      }
      cells[key] = best;
    } else {
      missingFields.push({ ...f, key });
      cells[key] = {
        value: null,
        originalValue: null,
        isEdited: false,
        confidence: null,
        method: 'not_detected',
        matchedAlias: null,
        rawSourceText: null,
        pageNumber: 1,
        reviewStatus: 'not_present',
      };
    }
  }

  if (mode === 'local_ollama' && missingFields.length > 0) {
    const aiRes = await extractWithLocalOllama(doc.combinedText, missingFields, ollamaUrl, ollamaModel, 1);
    if (aiRes) {
      for (const [k, item] of Object.entries(aiRes)) {
        cells[k] = {
          value: item.value,
          originalValue: item.value,
          isEdited: false,
          confidence: 84,
          method: 'local_ollama',
          matchedAlias: 'ollama_json',
          rawSourceText: item.raw_source_text,
          pageNumber: item.page_number,
          reviewStatus: 'review_suggested',
        };
      }
    }
  }

  const needsReview = Object.values(cells).some(
    (c) => c.reviewStatus === 'manual_review_required' || c.reviewStatus === 'review_suggested'
  );

  return {
    rowId: crypto.randomUUID(),
    documentId: doc.id,
    filename: doc.filename,
    reviewStatus: needsReview ? 'needs_review' : 'pending',
    processingMs: Math.round(performance.now() - t0),
    cells,
  };
}

export function parseNaturalLanguageFields(prompt: string): SchemaFieldDef[] {
  const cleaned = prompt
    .replace(/^(please\s+)?(extract|get|find|pull|capture|parse)\s+(the\s+)?/i, '')
    .replace(/\s+from\s+(every|each|all|the|these|my)\s+.*$/i, '');
  const parts = cleaned.split(/,|\band\b|\n|;/i);
  const seen = new Set<string>();
  const fields: SchemaFieldDef[] = [];

  for (const part of parts) {
    const label = part.replace(/^(the|a|an)\s+/i, '').trim().replace(/[.:-]+$/, '');
    if (label.length < 2 || label.length > 60) continue;
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const low = label.toLowerCase();
    let data_type: SchemaFieldDef['data_type'] = 'text';
    if (low.includes('email')) data_type = 'email';
    else if (low.includes('phone') || low.includes('mobile')) data_type = 'phone';
    else if (low.includes('date')) data_type = 'date';
    else if (low.includes('percent')) data_type = 'percentage';
    else if (low.includes('amount') || low.includes('total') || low.includes('tax')) data_type = low.includes('marks') ? 'integer' : 'currency';
    else if (low.includes('marks') || low.includes('count')) data_type = 'integer';
    else if (low.includes('number') || low.includes('no') || low.includes('id')) data_type = 'identifier';

    fields.push({
      name: label.replace(/\b\w/g, (c) => c.toUpperCase()),
      key,
      data_type,
      is_required: fields.length < 3,
      alternative_labels: [],
    });
  }
  return fields;
}

export function exportRowsInBrowser(
  rows: BrowserExtractedRow[],
  fields: SchemaFieldDef[],
  format: 'xlsx' | 'csv' | 'json',
  filenameBase = 'extractme_export'
) {
  if (format === 'json') {
    const payload = rows.map((r) => {
      const obj: Record<string, any> = { source_filename: r.filename, review_status: r.reviewStatus };
      for (const f of fields) {
        const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        obj[k] = r.cells[k]?.value ?? null;
      }
      return obj;
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `${filenameBase}.json`);
    return;
  }

  const sheetRows = rows.map((r) => {
    const obj: Record<string, string> = { 'Source File': sanitizeSpreadsheetValue(r.filename) };
    for (const f of fields) {
      const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      obj[f.name] = sanitizeSpreadsheetValue(r.cells[k]?.value);
    }
    obj['Review Status'] = r.reviewStatus;
    return obj;
  });

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Extracted Data');

  if (format === 'csv') {
    const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(ws);
    triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${filenameBase}.csv`);
  } else {
    XLSX.writeFile(wb, `${filenameBase}.xlsx`);
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
