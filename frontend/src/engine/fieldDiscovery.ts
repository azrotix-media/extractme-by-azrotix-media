import JSZip from 'jszip';
import type { SchemaFieldDef } from '../types';
import type { BrowserDocument } from './browserExtractor';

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
    // Path traversal protection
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

// Conflict guard: pairs of tokens that must NEVER be merged together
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

function canonicalTokens(label: string): string[] {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => SYNONYM_MAP[t] || t);
}

function areLabelsSemanticallyEquivalent(a: string, b: string): boolean {
  const ta = canonicalTokens(a);
  const tb = canonicalTokens(b);
  if (!ta.length || !tb.length) return false;

  const setA = new Set(ta);
  const setB = new Set(tb);

  // Never merge conflicting meanings (e.g. Total Marks vs Obtained Marks)
  for (const [x, y] of CONFLICT_PAIRS) {
    if ((setA.has(x) && setB.has(y)) || (setA.has(y) && setB.has(x))) {
      return false;
    }
  }

  const keyA = ta.join('_');
  const keyB = tb.join('_');
  if (keyA === keyB) return true;

  // Jaccard token overlap >= 0.75
  const inter = [...setA].filter((t) => setB.has(t)).length;
  const union = new Set([...setA, ...setB]).size;
  return union > 0 && inter / union >= 0.75;
}

export function discoverFieldsFromDocuments(
  docs: BrowserDocument[],
  options: { exhaustive?: boolean; sampleLimit?: number } = {}
): { fields: DiscoveredField[]; analyzedDocs: BrowserDocument[] } {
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
  }

  const clusters: RawCluster[] = [];

  const registerCandidate = (label: string, value: string, doc: BrowserDocument, category: string, conf: number) => {
    const cleanLabel = label.replace(/\s+/g, ' ').trim();
    const cleanVal = value.trim();
    if (!cleanLabel || cleanLabel.length < 2 || cleanLabel.length > 50 || !cleanVal) return;
    // Skip noisy sentence-like keys
    if (cleanLabel.split(' ').length > 5) return;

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
      };
      clusters.push(matched);
    } else {
      matched.originalLabels.add(cleanLabel);
    }

    matched.docIds.add(doc.id);
    matched.docNames.add(doc.filename);
    matched.categories[category] = (matched.categories[category] || 0) + 1;
    matched.confidences.push(conf);
    if (matched.samples.length < 4 && !matched.samples.includes(cleanVal)) {
      matched.samples.push(cleanVal.slice(0, 80));
    }
  };

  for (const doc of targetDocs) {
    const cat = detectDocumentCategory(doc.combinedText);
    doc.category = cat;

    for (const page of doc.pages) {
      const lines = page.text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      for (const line of lines) {
        // 1. Key-value pairs: Label: Value, Label - Value, Label = Value
        const kv = line.match(/^([A-Za-z][A-Za-z0-9\s./#&()-]{1,48}?)\s*[:=\-]\s*(.+)$/);
        if (kv) {
          registerCandidate(kv[1], kv[2], doc, cat, page.meanConfidence);
          continue;
        }

        // 2. Pipe-delimited table header detection
        if (line.includes('|')) {
          const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
          if (cells.length >= 2 && cells.length <= 8 && cells.every((c) => c.length < 30 && /^[A-Za-z]/.test(c))) {
            for (const h of cells) {
              registerCandidate(h, '(Table Column)', doc, cat, 80);
            }
          }
        }
      }
    }
  }

  const totalAnalyzed = Math.max(1, targetDocs.length);
  const discovered: DiscoveredField[] = clusters
    .map((c) => {
      const topCat = Object.entries(c.categories).sort((a, b) => b[1] - a[1])[0]?.[0] || 'general_document';
      const key = c.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'field';
      const docCount = c.docIds.size;
      const coveragePct = Math.round((docCount / totalAnalyzed) * 100);
      const avgConf = c.confidences.length
        ? Math.round(c.confidences.reduce((a, b) => a + b, 0) / c.confidences.length)
        : 75;

      return {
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
        confidence: avgConf,
        sourceDocs: Array.from(c.docNames),
        category: topCat,
        selected: coveragePct >= 30 || totalAnalyzed <= 3,
      };
    })
    .sort((a, b) => b.coveragePct - a.coveragePct || b.confidence - a.confidence);

  // Deduplicate keys if two distinct fields collided on snake_case
  const usedKeys = new Set<string>();
  for (const f of discovered) {
    let candidate = f.key;
    let idx = 2;
    while (usedKeys.has(candidate)) {
      candidate = `${f.key}_${idx++}`;
    }
    f.key = candidate;
    usedKeys.add(candidate);
  }

  return { fields: discovered, analyzedDocs: targetDocs };
}
