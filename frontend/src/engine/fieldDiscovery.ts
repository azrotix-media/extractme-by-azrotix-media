import JSZip from 'jszip';
import type { SchemaFieldDef } from '../types';
import {
  extractMatrixRowPairs,
  extractMultiKvPairs,
  extractSemesterMetrics,
  reconstructLinesFromText,
  type BrowserDocument,
} from './browserExtractor';
import { findCrossLangConcept, normalizeMultilingualLabel } from './multilingual';

export interface DiscoveredField {
  id: string;
  key: string;
  displayName: string;
  originalLabels: string[];
  dataType: SchemaFieldDef['data_type'];
  documentCount: number;
  totalAnalyzed: number;
  coveragePct: number;
  isEstimatedCoverage: boolean;
  sampleValues: string[];
  confidence: number;
  sourceDocs: string[];
  category: string;
  selected: boolean;
}

export interface RejectedCandidate {
  label: string;
  reason: string;
  sourceDoc: string;
}

const SUPPORTED_EXTS = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'docx', 'txt']);
const MAX_ZIP_FILES = 500;
const MAX_ZIP_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;

export async function extractZipInBrowser(zipFile: File): Promise<File[]> {
  const zip = await JSZip.loadAsync(await zipFile.arrayBuffer());
  const entries = Object.values(zip.files).filter((e) => !e.dir);

  if (entries.length > MAX_ZIP_FILES) {
    throw new Error(`ZIP archive contains ${entries.length} entries (max ${MAX_ZIP_FILES}).`);
  }

  let totalBytes = 0;
  const extracted: File[] = [];

  for (const entry of entries) {
    if (entry.name.includes('..') || entry.name.startsWith('/') || /^[a-zA-Z]:/.test(entry.name)) {
      throw new Error(`Unsafe path detected in ZIP archive: ${entry.name}`);
    }
    const baseName = entry.name.split('/').pop() || entry.name;
    const ext = (baseName.split('.').pop() || '').toLowerCase();
    if (!SUPPORTED_EXTS.has(ext)) continue;

    const blob = await entry.async('blob');
    totalBytes += blob.size;
    if (totalBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('ZIP archive exceeds 200 MB uncompressed safety limit.');
    }

    const file = new File([blob], baseName, { type: blob.type || 'application/octet-stream' });
    (file as any)._relativePath = `${zipFile.name}/${entry.name}`;
    extracted.push(file);
  }

  if (!extracted.length) {
    throw new Error(`No supported documents found inside ${zipFile.name}.`);
  }
  return extracted;
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  invoice: ['invoice', 'tax invoice', 'bill to', 'subtotal', 'amount due', 'gst', 'vat', 'invoice no'],
  marksheet: ['marksheet', 'statement of marks', 'semester', 'obtained marks', 'total marks', 'cgpa', 'enrolment'],
  resume: ['curriculum vitae', 'resume', 'experience', 'education', 'skills', 'projects', 'linkedin'],
  certificate: ['certificate', 'this is to certify', 'awarded to', 'completion', 'issued by'],
  receipt: ['receipt', 'cashier', 'transaction id', 'payment method', 'paid on'],
  purchase_order: ['purchase order', 'p.o.', 'po number', 'ship to', 'delivery date'],
};

export function detectDocumentCategory(text: string): string {
  const low = text.toLowerCase();
  let best = 'general_document';
  let bestScore = 0;
  for (const [cat, kws] of Object.entries(CATEGORY_KEYWORDS)) {
    const score = kws.reduce((acc, kw) => acc + (low.includes(kw) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = cat;
    }
  }
  return bestScore >= 2 ? best : 'general_document';
}

function inferDataType(label: string, samples: string[]): SchemaFieldDef['data_type'] {
  const lowLabel = label.toLowerCase();
  const sample = samples[0] || '';

  if (lowLabel.includes('email') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sample)) return 'email';
  if (lowLabel.includes('phone') || lowLabel.includes('mobile') || lowLabel.includes('tel')) return 'phone';
  if (lowLabel.includes('percent') || /^-?\d+(?:\.\d+)?\s*%$/.test(sample)) return 'percentage';
  if (lowLabel.includes('date') || lowLabel.includes('dob')) return 'date';
  if (/(?:[$€£₹]|USD|INR|EUR|GBP)/.test(sample) || lowLabel.includes('amount') || lowLabel.includes('tax') || lowLabel.includes('subtotal') || lowLabel.includes('price')) {
    if (!lowLabel.includes('marks')) return 'currency';
  }
  if (/^-?\d+$/.test(sample.replace(/,/g, '')) && !lowLabel.includes('no') && !lowLabel.includes('id')) return 'integer';
  if (/^-?\d+\.\d+$/.test(sample.replace(/,/g, ''))) return 'decimal';
  if (lowLabel.includes('no') || lowLabel.includes('id') || lowLabel.includes('number') || lowLabel.includes('code') || lowLabel.includes('reg')) {
    return 'identifier';
  }
  return 'text';
}

const CONFLICT_PAIRS: [string, string][] = [
  ['total', 'obtained'],
  ['total', 'subtotal'],
  ['total', 'tax'],
  ['issue', 'due'],
  ['start', 'end'],
  ['first', 'last'],
  ['buyer', 'vendor'],
  ['buyer', 'supplier'],
  ['min', 'max'],
];

const SYNONYM_MAP: Record<string, string> = {
  reg: 'registration',
  enrolment: 'registration',
  enrollment: 'registration',
  inv: 'invoice',
  no: 'number',
  num: 'number',
  id: 'number',
  candidate: 'student',
  applicant: 'student',
  mob: 'phone',
  mobile: 'phone',
  tel: 'phone',
  contact: 'phone',
  curr: 'currency',
  pct: 'percentage',
  percent: 'percentage',
  dob: 'date_of_birth',
  amt: 'amount',
  supplier: 'vendor',
  company: 'vendor',
};

const BOILERPLATE_RE = /^(page\s+\d+(\s+of\s+\d+)?|confidential|all\s+rights\s+reserved|generated\s+on|copyright|note|disclaimer|thank\s+you|step\s+\d+)$/i;

function canonicalTokens(label: string): string[] {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => SYNONYM_MAP[t] || t);
}

function areLabelsSemanticallyEquivalent(a: string, b: string): boolean {
  const cA = findCrossLangConcept(a);
  const cB = findCrossLangConcept(b);
  if (cA && cB && cA.canonicalEn === cB.canonicalEn) return true;

  const ta = canonicalTokens(a);
  const tb = canonicalTokens(b);
  if (!ta.length || !tb.length) return normalizeMultilingualLabel(a) === normalizeMultilingualLabel(b);

  const setA = new Set(ta);
  const setB = new Set(tb);

  for (const [x, y] of CONFLICT_PAIRS) {
    if ((setA.has(x) && setB.has(y)) || (setA.has(y) && setB.has(x))) {
      return false;
    }
  }

  if (ta.join('_') === tb.join('_')) return true;
  const inter = [...setA].filter((t) => setB.has(t)).length;
  const union = new Set([...setA, ...setB]).size;
  return union > 0 && inter / union >= 0.75;
}

function validateCandidateLabel(label: string, value: string): { ok: boolean; reason: string } {
  if (!label || label.length < 2 || label.length > 48) return { ok: false, reason: 'label_length_out_of_bounds' };
  if (label.split(/\s+/).length > 5) return { ok: false, reason: 'too_many_words_prose' };
  if (BOILERPLATE_RE.test(label)) return { ok: false, reason: 'boilerplate_or_page_number' };
  if (/^\d+([./-]\d+)*$/.test(label)) return { ok: false, reason: 'standalone_number' };
  if (!/[A-Za-z\u0900-\u097F]{2,}/.test(label)) return { ok: false, reason: 'no_alphabetic_word' };
  if (value.length > 160) return { ok: false, reason: 'value_too_long_paragraph' };
  return { ok: true, reason: 'ok' };
}

export function discoverFieldsFromDocuments(
  docs: BrowserDocument[],
  options: { exhaustive?: boolean; sampleLimit?: number } = {}
): {
  fields: DiscoveredField[];
  uncertainFields: DiscoveredField[];
  rejectedCandidates: RejectedCandidate[];
  analyzedDocs: BrowserDocument[];
} {
  const exhaustive = options.exhaustive ?? docs.length <= 20;
  const sampleLimit = options.sampleLimit ?? 15;
  const targetDocs = exhaustive ? docs : docs.slice(0, sampleLimit);
  const isEstimated = !exhaustive && docs.length > targetDocs.length;

  interface RawCluster {
    displayName: string;
    originalLabels: Set<string>;
    samples: string[];
    docIds: Set<string>;
    docNames: Set<string>;
    categories: Record<string, number>;
    confidences: number[];
    structScores: number[];
  }

  const clusters: RawCluster[] = [];
  const rejectedCandidates: RejectedCandidate[] = [];

  const registerCandidate = (
    label: string,
    value: string,
    doc: BrowserDocument,
    category: string,
    conf: number,
    structBonus: number
  ) => {
    const cleanLabel = label.replace(/\s+/g, ' ').trim();
    const cleanVal = value.trim();
    const check = validateCandidateLabel(cleanLabel, cleanVal);
    if (!check.ok) {
      if (rejectedCandidates.length < 100) {
        rejectedCandidates.push({ label: cleanLabel.slice(0, 60), reason: check.reason, sourceDoc: doc.filename });
      }
      return;
    }

    let matched = clusters.find((c) => areLabelsSemanticallyEquivalent(c.displayName, cleanLabel));
    if (!matched) {
      matched = {
        displayName: cleanLabel.replace(/\b\w/g, (ch) => ch.toUpperCase()),
        originalLabels: new Set([cleanLabel]),
        samples: [],
        docIds: new Set(),
        docNames: new Set(),
        categories: {},
        confidences: [],
        structScores: [],
      };
      clusters.push(matched);
    } else {
      matched.originalLabels.add(cleanLabel);
    }

    matched.docIds.add(doc.id);
    matched.docNames.add(doc.filename);
    matched.categories[category] = (matched.categories[category] || 0) + 1;
    matched.confidences.push(conf);
    matched.structScores.push(structBonus);
    if (matched.samples.length < 4 && !matched.samples.includes(cleanVal)) {
      matched.samples.push(cleanVal.slice(0, 80));
    }
  };

  for (const doc of targetDocs) {
    const cat = detectDocumentCategory(doc.combinedText);
    doc.category = cat;

    // Register per-semester SGPA columns and Final CGPA when multi-semester grade card is detected
    const { semSgpa, finalCgpa } = extractSemesterMetrics(doc);
    for (const s of semSgpa) {
      registerCandidate(`Sem ${s.sem} SGPA`, s.sgpa, doc, cat, 95, 96);
    }
    if (finalCgpa) {
      registerCandidate('Final CGPA', finalCgpa, doc, cat, 95, 95);
    }

    for (const page of doc.pages) {
      const lines = page.lines?.length ? page.lines : reconstructLinesFromText(page.text);

      for (const lineObj of lines) {
        const line = lineObj.text;

        const multiKvs = extractMultiKvPairs(line);
        if (multiKvs.length > 0) {
          for (const kv of multiKvs) {
            registerCandidate(kv.label, kv.value, doc, cat, page.meanConfidence, 92);
          }
          continue;
        }

        const matrixRows = extractMatrixRowPairs(line);
        if (matrixRows.length > 0) {
          for (const mr of matrixRows) {
            registerCandidate(mr.label, mr.value, doc, cat, page.meanConfidence, 86);
          }
          continue;
        }

        if (lineObj.columns.length >= 2) {
          for (let c = 0; c < lineObj.columns.length - 1; c++) {
            const leftCol = lineObj.columns[c].replace(/[:-]+$/, '').trim();
            const rightCol = lineObj.columns[c + 1].trim();
            if (/^[A-Za-z\u0900-\u097F]/.test(leftCol)) {
              registerCandidate(leftCol, rightCol, doc, cat, page.meanConfidence, 84);
            }
          }
        }

        if (line.includes('|')) {
          const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
          if (cells.length >= 2 && cells.length <= 8 && cells.every((c) => c.length < 30 && /^[A-Za-z]/.test(c))) {
            for (const h of cells) {
              registerCandidate(h, '(Table Column)', doc, cat, 82, 78);
            }
          }
        }
      }
    }
  }

  const totalAnalyzed = Math.max(1, targetDocs.length);
  const usedKeys = new Set<string>();
  const fields: DiscoveredField[] = [];
  const uncertainFields: DiscoveredField[] = [];

  for (const c of clusters) {
    const topCat = Object.entries(c.categories).sort((a, b) => b[1] - a[1])[0]?.[0] || 'general_document';
    const concept = findCrossLangConcept(c.displayName);
    const rawForKey = concept ? concept.canonicalEn : c.displayName;
    const baseKey = rawForKey.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, '_').replace(/^_|_$/g, '') || 'field';
    let key = baseKey;
    let idx = 2;
    while (usedKeys.has(key)) key = `${baseKey}_${idx++}`;
    usedKeys.add(key);

    const docCount = c.docIds.size;
    const coveragePct = Math.round((docCount / totalAnalyzed) * 100);
    const avgOcr = c.confidences.length ? c.confidences.reduce((a, b) => a + b, 0) / c.confidences.length : 75;
    const avgStruct = c.structScores.length ? c.structScores.reduce((a, b) => a + b, 0) / c.structScores.length : 70;
    const recurrenceBonus = Math.min(100, coveragePct + 25);
    const score = Math.round(avgStruct * 0.45 + avgOcr * 0.35 + recurrenceBonus * 0.2);

    const item: DiscoveredField = {
      id: crypto.randomUUID(),
      key,
      displayName: c.displayName,
      originalLabels: Array.from(c.originalLabels),
      dataType: inferDataType(c.displayName, c.samples),
      documentCount: docCount,
      totalAnalyzed,
      coveragePct,
      isEstimatedCoverage: isEstimated,
      sampleValues: c.samples,
      confidence: score,
      sourceDocs: Array.from(c.docNames),
      category: topCat,
      selected: score >= 55 && (coveragePct >= 30 || totalAnalyzed <= 3),
    };

    if (score >= 55) fields.push(item);
    else uncertainFields.push(item);
  }

  fields.sort((a, b) => b.coveragePct - a.coveragePct || b.confidence - a.confidence);
  return { fields, uncertainFields, rejectedCandidates, analyzedDocs: targetDocs };
}
