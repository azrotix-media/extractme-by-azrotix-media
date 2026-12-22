import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';
import * as XLSX from 'xlsx';
import type { SchemaFieldDef } from '../types';
import { extractWithLocalOllama, type ProcessingMode } from './aiProviders';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface BrowserPage {
  pageNumber: number;
  text: string;
  previewDataUrl?: string;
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
  isEdited: boolean;
  confidence: number | null;
  method: string;
  rawSourceText: string | null;
  pageNumber: number;
  reviewStatus: 'verified' | 'review_suggested' | 'manual_review_required' | 'missing' | 'approved';
}

export interface BrowserExtractedRow {
  rowId: string;
  documentId: string;
  filename: string;
  reviewStatus: 'pending' | 'approved' | 'needs_review';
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

export async function parseBrowserDocument(
  file: File,
  existingHashes: Set<string>,
  ocrLang = 'eng',
  onProgress?: (msg: string) => void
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
      const rawText = textContent.items
        .map((it: any) => ('str' in it ? it.str : ''))
        .join(' ')
        .replace(/\s{2,}/g, '\n')
        .trim();

      // Render preview canvas
      const viewport = page.getViewport({ scale: 1.4 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport }).promise;
      }
      const previewDataUrl = canvas.toDataURL('image/png');

      if (rawText.length >= 25) {
        pages.push({
          pageNumber: i,
          text: rawText,
          previewDataUrl,
          engine: 'direct_text',
          meanConfidence: 99,
        });
      } else {
        onProgress?.(`Running Tesseract OCR on ${file.name} (page ${i}/${pdf.numPages})...`);
        const ocr = await ocrCanvasOrImage(canvas, ocrLang);
        pages.push({
          pageNumber: i,
          text: ocr.text,
          previewDataUrl,
          engine: 'tesseract_js',
          meanConfidence: ocr.confidence,
        });
      }
    }
  } else if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) {
    onProgress?.(`Running Tesseract OCR on ${file.name}...`);
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
    const ocr = await ocrCanvasOrImage(dataUrl, ocrLang);
    pages.push({
      pageNumber: 1,
      text: ocr.text,
      previewDataUrl: dataUrl,
      engine: 'tesseract_js',
      meanConfidence: ocr.confidence,
    });
  } else if (ext === 'docx') {
    onProgress?.(`Extracting DOCX text from ${file.name}...`);
    const buf = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer: buf });
    pages.push({
      pageNumber: 1,
      text: res.value.trim(),
      engine: 'direct_text',
      meanConfidence: 99,
    });
  } else {
    const txt = await file.text();
    pages.push({
      pageNumber: 1,
      text: txt.trim(),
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

function similarity(a: string, b: string): number {
  const s1 = a.toLowerCase().trim();
  const s2 = b.toLowerCase().trim();
  if (s1 === s2) return 100;
  if (s1.includes(s2) || s2.includes(s1)) return 86;
  const w1 = new Set(s1.split(/\s+/));
  const w2 = new Set(s2.split(/\s+/));
  const inter = [...w1].filter((w) => w2.has(w)).length;
  const union = new Set([...w1, ...w2]).size;
  return union ? Math.round((inter / union) * 100) : 0;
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

export async function extractDocumentInBrowser(
  doc: BrowserDocument,
  fields: SchemaFieldDef[],
  mode: ProcessingMode,
  ollamaUrl = 'http://127.0.0.1:11434',
  ollamaModel = 'qwen2.5:1.5b'
): Promise<BrowserExtractedRow> {
  const cells: Record<string, BrowserExtractedCell> = {};
  const missingFields: SchemaFieldDef[] = [];

  for (const f of fields) {
    const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const labels = [f.name, ...(f.alternative_labels || [])];
    let best: BrowserExtractedCell | null = null;

    for (const page of doc.pages) {
      const lines = page.text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const kv = line.match(/^([^:=\-|]{2,60}?)\s*[:=\-|]\s*(.+)$/);
        if (kv) {
          const left = kv[1].trim();
          const right = kv[2].trim();
          const score = Math.max(...labels.map((l) => similarity(left, l)));
          if (score >= 72 && right) {
            const conf = Math.min(99, Math.round(score * 0.55 + page.meanConfidence * 0.45));
            if (!best || conf > (best.confidence || 0)) {
              best = {
                value: right,
                originalValue: right,
                isEdited: false,
                confidence: conf,
                method: score === 100 ? 'direct_rule' : 'fuzzy_label',
                rawSourceText: line.slice(0, 300),
                pageNumber: page.pageNumber,
                reviewStatus: conf >= 90 ? 'verified' : conf >= 70 ? 'review_suggested' : 'manual_review_required',
              };
            }
          }
        }
      }

      if (!best && (f.data_type === 'email' || f.data_type === 'phone')) {
        const m = page.text.match(TYPE_REGEX[f.data_type]);
        if (m) {
          best = {
            value: m[0],
            originalValue: m[0],
            isEdited: false,
            confidence: 90,
            method: 'regex',
            rawSourceText: m[0],
            pageNumber: page.pageNumber,
            reviewStatus: 'verified',
          };
        }
      }
    }

    if (best) {
      cells[key] = best;
    } else {
      missingFields.push({ ...f, key });
      cells[key] = {
        value: null,
        originalValue: null,
        isEdited: false,
        confidence: null,
        method: 'rule',
        rawSourceText: null,
        pageNumber: 1,
        reviewStatus: 'missing',
      };
    }
  }

  // Optional Local Ollama enhancement for missing fields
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
  filenameBase = 'docgrid_export'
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
    const csv = XLSX.utils.sheet_to_csv(ws);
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
