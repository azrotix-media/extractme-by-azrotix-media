import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  extractDocumentInBrowser,
  parseBrowserDocument,
  type BrowserDocument,
  type BrowserExtractedRow,
  type OcrStrategy,
} from '../engine/browserExtractor';
import {
  discoverFieldsFromDocuments,
  extractZipInBrowser,
  type DiscoveredField,
  type RejectedCandidate,
} from '../engine/fieldDiscovery';
import { detectBrowserCapabilities, type ProcessingMode, type ProviderCapabilities } from '../engine/aiProviders';
import { clearLearnedRules, learnFromVerifiedRow, loadLearnedRules } from '../engine/localTraining';
import { useToast } from '../components/Toast';
import { resolveUiLanguage, TRANSLATIONS, type UiLanguage } from '../i18n/translations';
import type { SchemaFieldDef } from '../types';

export interface LocalTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  isBuiltin: boolean;
  fields: SchemaFieldDef[];
}

export const BUILTIN_TEMPLATES: LocalTemplate[] = [
  {
    id: 'tpl-invoice',
    name: 'Invoice (Standard)',
    category: 'Finance',
    description: 'Vendor, invoice number, dates, tax, and total payable.',
    isBuiltin: true,
    fields: [
      { name: 'Vendor Name', key: 'vendor_name', data_type: 'text', is_required: true, alternative_labels: ['Supplier', 'From', 'Company'] },
      { name: 'Invoice Number', key: 'invoice_number', data_type: 'identifier', is_required: true, alternative_labels: ['Invoice No', 'Inv No', 'Bill No'] },
      { name: 'Invoice Date', key: 'invoice_date', data_type: 'date', is_required: false, alternative_labels: ['Date', 'Bill Date'] },
      { name: 'Tax Amount', key: 'tax_amount', data_type: 'currency', is_required: false, alternative_labels: ['GST', 'VAT', 'Tax'] },
      { name: 'Total Amount', key: 'total_amount', data_type: 'currency', is_required: true, alternative_labels: ['Grand Total', 'Total Payable', 'Total'] },
    ],
  },
  {
    id: 'tpl-marksheet',
    name: 'Student Marksheet',
    category: 'Education',
    description: 'Student identity, enrolment number, semester, marks, and percentage.',
    isBuiltin: true,
    fields: [
      { name: 'Student Name', key: 'student_name', data_type: 'text', is_required: true, alternative_labels: ['Candidate Name', 'Name'] },
      { name: 'Registration Number', key: 'registration_number', data_type: 'identifier', is_required: true, alternative_labels: ['Enrolment No.', 'Reg. No.', 'Roll No'] },
      { name: 'Semester', key: 'semester', data_type: 'text', is_required: false, alternative_labels: ['Sem', 'Term'] },
      { name: 'Total Marks', key: 'total_marks', data_type: 'integer', is_required: true, alternative_labels: ['Max Marks', 'Maximum Marks'] },
      { name: 'Obtained Marks', key: 'obtained_marks', data_type: 'integer', is_required: true, alternative_labels: ['Marks Obtained', 'Secured Marks'] },
      { name: 'Percentage', key: 'percentage', data_type: 'percentage', is_required: false, alternative_labels: ['Percent', '%'] },
    ],
  },
  {
    id: 'tpl-resume',
    name: 'Resume / CV',
    category: 'HR',
    description: 'Candidate name, email, phone, experience, and highest degree.',
    isBuiltin: true,
    fields: [
      { name: 'Candidate Name', key: 'candidate_name', data_type: 'text', is_required: true, alternative_labels: ['Name', 'Full Name'] },
      { name: 'Email', key: 'email', data_type: 'email', is_required: true, alternative_labels: ['E-mail'] },
      { name: 'Phone Number', key: 'phone_number', data_type: 'phone', is_required: false, alternative_labels: ['Mobile', 'Contact No', 'Phone'] },
      { name: 'Years Experience', key: 'years_experience', data_type: 'decimal', is_required: false, alternative_labels: ['Experience'] },
      { name: 'Highest Degree', key: 'highest_degree', data_type: 'text', is_required: false, alternative_labels: ['Education', 'Qualification'] },
    ],
  },
];

export type ProcessingStage =
  | 'Reading documents'
  | 'Detecting document type'
  | 'Extracting text'
  | 'Running OCR'
  | 'Discovering available fields'
  | 'Identifying requested fields'
  | 'Validating results'
  | 'Preparing spreadsheet';

export interface ProcessingState {
  active: boolean;
  stage: ProcessingStage;
  currentDocument: string;
  completed: number;
  failed: number;
  total: number;
  elapsedMs: number;
}

interface BrowserSessionContextValue {
  docs: BrowserDocument[];
  discoveredFields: DiscoveredField[];
  uncertainFields: DiscoveredField[];
  rejectedCandidates: RejectedCandidate[];
  setDiscoveredFields: React.Dispatch<React.SetStateAction<DiscoveredField[]>>;
  fields: SchemaFieldDef[];
  setFields: React.Dispatch<React.SetStateAction<SchemaFieldDef[]>>;
  rows: BrowserExtractedRow[];
  setRows: React.Dispatch<React.SetStateAction<BrowserExtractedRow[]>>;
  selectedRowIds: string[];
  setSelectedRowIds: React.Dispatch<React.SetStateAction<string[]>>;
  mode: ProcessingMode;
  setMode: (m: ProcessingMode) => void;
  ocrStrategy: OcrStrategy;
  setOcrStrategy: (s: OcrStrategy) => void;
  ocrLang: string;
  setOcrLang: (l: string) => void;
  uiLang: UiLanguage;
  setUiLang: (l: UiLanguage) => void;
  t: (typeof TRANSLATIONS)['en'] | (typeof TRANSLATIONS)['hi'];
  ollamaUrl: string;
  setOllamaUrl: (u: string) => void;
  ollamaModel: string;
  setOllamaModel: (m: string) => void;
  capabilities: ProviderCapabilities | null;
  refreshCapabilities: () => Promise<void>;
  processing: ProcessingState;
  addFiles: (files: FileList | File[], autoDiscover?: boolean, autoExtract?: boolean) => Promise<boolean>;
  loadSyntheticMixedSamples: () => Promise<void>;
  reprocessDocument: (docId: string, strategy: OcrStrategy) => Promise<void>;
  persistSession: boolean;
  setPersistSession: (v: boolean) => void;
  selfTrainEnabled: boolean;
  setSelfTrainEnabled: (v: boolean) => void;
  learnedRulesCount: number;
  trainFromCurrentResults: () => void;
  resetLearnedMemory: () => void;
  runDiscovery: (exhaustive?: boolean, docsOverride?: BrowserDocument[]) => void;
  toggleDiscoveredField: (id: string) => void;
  selectAllDiscovered: (selected: boolean) => void;
  renameDiscoveredField: (id: string, newName: string) => void;
  mergeDiscoveredFields: (ids: string[], mergedName: string) => void;
  removeDiscoveredField: (id: string) => void;
  addCustomDiscoveredField: (name: string, dataType: SchemaFieldDef['data_type']) => void;
  reorderDiscoveredField: (id: string, direction: 'up' | 'down') => void;
  runExtraction: () => Promise<boolean>;
  cancelProcessing: () => void;
  removeDocument: (docId: string) => void;
  updateCell: (rowId: string, fieldKey: string, value: string | null) => void;
  verifyRow: (rowId: string, status?: 'approved' | 'needs_review') => void;
  clearAllData: () => void;
  templates: LocalTemplate[];
  applyTemplate: (tpl: LocalTemplate) => void;
  saveCustomTemplate: (name: string, category: string, description: string, tplFields: SchemaFieldDef[]) => void;
  deleteCustomTemplate: (id: string) => void;
}

const BrowserSessionContext = createContext<BrowserSessionContextValue | null>(null);

export const BrowserSessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { notify } = useToast();
  const [docs, setDocs] = useState<BrowserDocument[]>([]);
  const [discoveredFields, setDiscoveredFields] = useState<DiscoveredField[]>([]);
  const [uncertainFields, setUncertainFields] = useState<DiscoveredField[]>([]);
  const [rejectedCandidates, setRejectedCandidates] = useState<RejectedCandidate[]>([]);
  const [fields, setFields] = useState<SchemaFieldDef[]>([]);
  const [rows, setRows] = useState<BrowserExtractedRow[]>([]);
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [mode, setMode] = useState<ProcessingMode>('basic');
  const [ocrStrategy, setOcrStrategy] = useState<OcrStrategy>('smart');
  const [ocrLang, setOcrLang] = useState('eng');
  const [uiLang, setUiLang] = useState<UiLanguage>('auto');
  const t = TRANSLATIONS[resolveUiLanguage(uiLang)];
  const [ollamaUrl, setOllamaUrl] = useState('http://127.0.0.1:11434');
  const [ollamaModel, setOllamaModel] = useState('qwen2.5:1.5b');
  const [capabilities, setCapabilities] = useState<ProviderCapabilities | null>(null);
  const [customTemplates, setCustomTemplates] = useState<LocalTemplate[]>([]);
  const [persistSession, setPersistSession] = useState<boolean>(() => localStorage.getItem('extractme_persist_session') !== 'false');
  const [selfTrainEnabled, setSelfTrainEnabled] = useState<boolean>(() => localStorage.getItem('extractme_self_train') !== 'false');
  const [learnedRulesCount, setLearnedRulesCount] = useState<number>(() => loadLearnedRules().length);

  useEffect(() => {
    localStorage.setItem('extractme_self_train', String(selfTrainEnabled));
  }, [selfTrainEnabled]);

  useEffect(() => {
    localStorage.setItem('extractme_persist_session', String(persistSession));
  }, [persistSession]);

  // IndexedDB local session recovery (100% browser-only)
  const idbPutSession = (payload: {
    docs: BrowserDocument[];
    discoveredFields: DiscoveredField[];
    fields: SchemaFieldDef[];
    rows: BrowserExtractedRow[];
  }) => {
    if (typeof indexedDB === 'undefined') return;
    try {
      const req = indexedDB.open('extractme_session_db', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('session')) req.result.createObjectStore('session');
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('session', 'readwrite');
        tx.objectStore('session').put(payload, 'active');
      };
    } catch {
      // Ignore storage quota errors
    }
  };

  const idbClearSession = () => {
    if (typeof indexedDB === 'undefined') return;
    try {
      const req = indexedDB.open('extractme_session_db', 1);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('session')) return;
        const tx = db.transaction('session', 'readwrite');
        tx.objectStore('session').delete('active');
      };
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (!persistSession || typeof indexedDB === 'undefined') return;
    try {
      const req = indexedDB.open('extractme_session_db', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('session')) req.result.createObjectStore('session');
      };
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('session')) return;
        const tx = db.transaction('session', 'readonly');
        const getReq = tx.objectStore('session').get('active');
        getReq.onsuccess = () => {
          const saved = getReq.result as
            | { docs?: BrowserDocument[]; discoveredFields?: DiscoveredField[]; fields?: SchemaFieldDef[]; rows?: BrowserExtractedRow[] }
            | undefined;
          if (saved?.docs?.length) {
            setDocs(saved.docs);
            if (saved.discoveredFields) setDiscoveredFields(saved.discoveredFields);
            if (saved.fields) setFields(saved.fields);
            if (saved.rows) setRows(saved.rows);
          }
        };
      };
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    if (!persistSession) return;
    if (docs.length === 0 && rows.length === 0) return;
    idbPutSession({ docs, discoveredFields, fields, rows });
  }, [docs, discoveredFields, fields, rows, persistSession]);

  const cancelRef = useRef(false);
  const [processing, setProcessing] = useState<ProcessingState>({
    active: false,
    stage: 'Reading documents',
    currentDocument: '',
    completed: 0,
    failed: 0,
    total: 0,
    elapsedMs: 0,
  });

  const refreshCapabilities = async () => {
    const c = await detectBrowserCapabilities(ollamaUrl);
    setCapabilities(c);
    if (c.ollamaAvailable && c.ollamaModels.length > 0 && !c.ollamaModels.includes(ollamaModel)) {
      setOllamaModel(c.ollamaModels[0]);
    }
  };

  useEffect(() => {
    refreshCapabilities();
  }, [ollamaUrl]);

  const runDiscovery = (exhaustive?: boolean, docsOverride?: BrowserDocument[]) => {
    const targetDocs = docsOverride || docs;
    if (!targetDocs.length) return;
    const { fields: discovered, uncertainFields: uncertain, rejectedCandidates: rejected } = discoverFieldsFromDocuments(targetDocs, { exhaustive });
    setDiscoveredFields(discovered);
    setUncertainFields(uncertain);
    setRejectedCandidates(rejected);
    notify('success', `Discovered ${discovered.length} field(s) across ${targetDocs.length} document(s)`);
  };

  const addFiles = async (fileInput: FileList | File[], autoDiscover = true, autoExtract = false): Promise<boolean> => {
    const rawArr = Array.from(fileInput);
    if (!rawArr.length) return false;

    // Expand any ZIP archives safely
    const expandedFiles: File[] = [];
    for (const f of rawArr) {
      if (f.name.toLowerCase().endsWith('.zip')) {
        try {
          const inner = await extractZipInBrowser(f);
          expandedFiles.push(...inner);
        } catch (err: any) {
          notify('error', `ZIP Error (${f.name})`, err.message);
        }
      } else {
        expandedFiles.push(f);
      }
    }
    if (!expandedFiles.length) return false;

    cancelRef.current = false;
    const t0 = performance.now();
    setProcessing({
      active: true,
      stage: 'Reading documents',
      currentDocument: expandedFiles[0].name,
      completed: 0,
      failed: 0,
      total: expandedFiles.length,
      elapsedMs: 0,
    });

    const existingHashes = new Set(docs.map((d) => d.sha256));
    const added: BrowserDocument[] = [];
    let failed = 0;

    try {
      for (let i = 0; i < expandedFiles.length; i++) {
        if (cancelRef.current) break;
        const f = expandedFiles[i];
        setProcessing((p) => ({
          ...p,
          stage: 'Extracting text',
          currentDocument: f.name,
          elapsedMs: Math.round(performance.now() - t0),
        }));
        try {
          const parsed = await parseBrowserDocument(f, existingHashes, ocrLang, (msg) => {
            const isOcr = msg.toLowerCase().includes('ocr');
            setProcessing((p) => ({
              ...p,
              stage: isOcr ? 'Running OCR' : 'Extracting text',
              currentDocument: f.name,
              elapsedMs: Math.round(performance.now() - t0),
            }));
          }, ocrStrategy);
          existingHashes.add(parsed.sha256);
          added.push(parsed);
        } catch {
          failed += 1;
        }
        setProcessing((p) => ({
          ...p,
          completed: added.length,
          failed,
          elapsedMs: Math.round(performance.now() - t0),
        }));
      }

      const nextDocs = [...docs, ...added];
      setDocs(nextDocs);

      if (autoDiscover && nextDocs.length > 0) {
        setProcessing((p) => ({ ...p, stage: 'Discovering available fields' }));
        const disc = discoverFieldsFromDocuments(nextDocs, { exhaustive: nextDocs.length <= 20 });
        setDiscoveredFields(disc.fields);
        setUncertainFields(disc.uncertainFields);
        setRejectedCandidates(disc.rejectedCandidates);

        if (autoExtract && disc.fields.some((f) => f.selected)) {
          const activeSchema: SchemaFieldDef[] = disc.fields
            .filter((f) => f.selected)
            .map((df) => ({
              name: df.displayName,
              key: df.key,
              data_type: df.dataType,
              is_required: false,
              alternative_labels: df.originalLabels,
            }));
          setFields(activeSchema);
          setProcessing((p) => ({ ...p, stage: 'Identifying requested fields', completed: 0, total: nextDocs.length }));
          const out: BrowserExtractedRow[] = [];
          for (let i = 0; i < nextDocs.length; i++) {
            try {
              const row = await extractDocumentInBrowser(nextDocs[i], activeSchema, mode, ollamaUrl, ollamaModel);
              out.push(row);
            } catch {
              // Skip failed doc
            }
            setProcessing((p) => ({ ...p, completed: out.length }));
          }
          setRows(out);
          setSelectedRowIds([]);
          notify('success', `Extracted ${out.length} document(s) automatically`);
          return true;
        }
      }

      if (failed) {
        notify('error', `${failed} file(s) could not be read`);
      }
      return false;
    } catch (err) {
      notify('error', 'Document processing failed', err instanceof Error ? err.message : 'Unexpected processing error');
      return false;
    } finally {
      setProcessing((p) => ({ ...p, active: false }));
    }
  };

  const loadSyntheticMixedSamples = async () => {
    const f1 = new File(
      [
        'TAX INVOICE (SYNTHETIC SAMPLE)\nVendor Name: Northwind Industrial Supply\nInvoice Number: INV-2026-041\nInvoice Date: 2026-11-14\nTax Amount: $216.00\nTotal Amount: $1,416.00\n',
      ],
      'invoices/SYNTHETIC_INV_01.txt',
      { type: 'text/plain' }
    );
    const f2 = new File(
      [
        'STATEMENT OF MARKS (SYNTHETIC SAMPLE)\nStudent Name: Aarav Sharma\nEnrolment No.: REG-2024-8812\nSemester: Semester VI\nTotal Marks: 500\nObtained Marks: 438\nPercentage: 87.6%\n',
      ],
      'academic/SYNTHETIC_MARKSHEET_01.txt',
      { type: 'text/plain' }
    );
    const f3 = new File(
      [
        'RESUME (SYNTHETIC SAMPLE)\nCandidate Name: Priya Nair\nEmail: priya.nair@example.org\nMobile: +91-98200-11223\nHighest Degree: M.Tech Computer Science\n',
      ],
      'resumes/SYNTHETIC_RESUME_01.txt',
      { type: 'text/plain' }
    );
    const f4 = new File(
      [
        'अंकपत्र / MARKSHEET (SYNTHETIC SAMPLE)\nछात्र का नाम: राजेश कुमार वर्मा\nपंजीकरण संख्या: HIN-2026-4410\nकुल अंक: 500\nप्राप्त अंक: 445\nप्रतिशत: 89.0%\n',
      ],
      'academic/SYNTHETIC_HINDI_MARKSHEET.txt',
      { type: 'text/plain' }
    );

    const filesToAdd: File[] = [f1, f2, f3, f4];
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 760;
      canvas.height = 460;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#f6f4ee';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.translate(380, 230);
        ctx.rotate(-0.025);
        ctx.translate(-380, -230);
        ctx.fillStyle = '#1f2937';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText('SYNTHETIC SCANNED RECEIPT', 50, 70);
        ctx.font = '20px monospace';
        ctx.fillText('Vendor Name: Metro Office Mart', 50, 130);
        ctx.fillText('Invoice Number: RCP-2026-908', 50, 175);
        ctx.fillText('Invoice Date: 2026-12-01', 50, 220);
        ctx.fillText('Total Amount: $340.00', 50, 265);
        ctx.restore();
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
        if (blob) {
          filesToAdd.push(new File([blob], 'scanned/SYNTHETIC_SCANNED_RECEIPT.png', { type: 'image/png' }));
        }
      }
    } catch {
      // Canvas unavailable
    }

    await addFiles(filesToAdd, true);
  };

  const reprocessDocument = async (docId: string, strategy: OcrStrategy) => {
    const doc = docs.find((d) => d.id === docId);
    if (!doc) return;
    setProcessing({
      active: true,
      stage: 'Running OCR',
      currentDocument: doc.filename,
      completed: 0,
      failed: 0,
      total: 1,
      elapsedMs: 0,
    });
    try {
      let updatedDoc = doc;
      const previewUrl = doc.pages[0]?.previewDataUrl;
      if (previewUrl) {
        const res = await fetch(previewUrl);
        const blob = await res.blob();
        const imgFile = new File([blob], doc.filename.replace(/\.[^.]+$/, '.png'), { type: 'image/png' });
        const reparsed = await parseBrowserDocument(imgFile, new Set<string>(), ocrLang, () => {}, strategy);
        updatedDoc = { ...doc, pages: reparsed.pages, combinedText: reparsed.combinedText };
        setDocs((prev) => prev.map((d) => (d.id === docId ? updatedDoc : d)));
      }
      if (fields.length > 0) {
        const newRow = await extractDocumentInBrowser(updatedDoc, fields, mode, ollamaUrl, ollamaModel);
        setRows((prev) => prev.map((r) => (r.documentId === docId ? newRow : r)));
      }
      notify('success', `Re-scanned "${doc.filename}" with ${strategy} mode`);
    } catch {
      notify('error', `Could not re-scan "${doc.filename}"`);
    } finally {
      setProcessing((p) => ({ ...p, active: false }));
    }
  };

  const toggleDiscoveredField = (id: string) => {
    setDiscoveredFields((prev) => prev.map((f) => (f.id === id ? { ...f, selected: !f.selected } : f)));
  };

  const selectAllDiscovered = (selected: boolean) => {
    setDiscoveredFields((prev) => prev.map((f) => ({ ...f, selected })));
  };

  const renameDiscoveredField = (id: string, newName: string) => {
    setDiscoveredFields((prev) =>
      prev.map((f) =>
        f.id === id
          ? {
              ...f,
              displayName: newName,
              key: newName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || f.key,
            }
          : f
      )
    );
  };

  const mergeDiscoveredFields = (ids: string[], mergedName: string) => {
    if (ids.length < 2) return;
    const toMerge = discoveredFields.filter((f) => ids.includes(f.id));
    if (toMerge.length < 2) return;

    const mergedLabels = Array.from(new Set(toMerge.flatMap((f) => [f.displayName, ...f.originalLabels])));
    const mergedSamples = Array.from(new Set(toMerge.flatMap((f) => f.sampleValues))).slice(0, 5);
    const mergedDocs = Array.from(new Set(toMerge.flatMap((f) => f.sourceDocs)));
    const totalAnalyzed = toMerge[0].totalAnalyzed;
    const mergedField: DiscoveredField = {
      id: crypto.randomUUID(),
      key: mergedName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || toMerge[0].key,
      displayName: mergedName,
      originalLabels: mergedLabels,
      dataType: toMerge[0].dataType,
      documentCount: mergedDocs.length,
      totalAnalyzed,
      coveragePct: Math.min(100, Math.round((mergedDocs.length / Math.max(1, totalAnalyzed)) * 100)),
      isEstimatedCoverage: toMerge[0].isEstimatedCoverage,
      sampleValues: mergedSamples,
      confidence: Math.round(toMerge.reduce((a, b) => a + b.confidence, 0) / toMerge.length),
      sourceDocs: mergedDocs,
      category: toMerge[0].category,
      selected: true,
    };

    const idSet = new Set(ids);
    setDiscoveredFields((prev) => [mergedField, ...prev.filter((f) => !idSet.has(f.id))]);
    notify('success', `Merged ${toMerge.length} fields into "${mergedName}"`);
  };

  const removeDiscoveredField = (id: string) => {
    setDiscoveredFields((prev) => prev.filter((f) => f.id !== id));
  };

  const addCustomDiscoveredField = (name: string, dataType: SchemaFieldDef['data_type']) => {
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'custom_field';
    const custom: DiscoveredField = {
      id: crypto.randomUUID(),
      key,
      displayName: name,
      originalLabels: [name],
      dataType,
      documentCount: 0,
      totalAnalyzed: docs.length,
      coveragePct: 0,
      isEstimatedCoverage: false,
      sampleValues: [],
      confidence: 100,
      sourceDocs: [],
      category: 'custom',
      selected: true,
    };
    setDiscoveredFields((prev) => [...prev, custom]);
  };

  const reorderDiscoveredField = (id: string, direction: 'up' | 'down') => {
    setDiscoveredFields((prev) => {
      const idx = prev.findIndex((f) => f.id === id);
      if (idx === -1) return prev;
      const target = direction === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const runExtraction = async (): Promise<boolean> => {
    if (!docs.length) {
      notify('warning', 'No documents loaded');
      return false;
    }

    const selectedDiscovered = discoveredFields.filter((f) => f.selected);
    const activeSchema: SchemaFieldDef[] = selectedDiscovered.length
      ? selectedDiscovered.map((df) => ({
          name: df.displayName,
          key: df.key,
          data_type: df.dataType,
          is_required: false,
          alternative_labels: df.originalLabels,
        }))
      : fields;

    if (!activeSchema.length) {
      notify('warning', 'Select at least one field before extracting');
      return false;
    }

    setFields(activeSchema);
    cancelRef.current = false;
    const t0 = performance.now();
    const out: BrowserExtractedRow[] = [];
    let failed = 0;

    setProcessing({
      active: true,
      stage: 'Identifying requested fields',
      currentDocument: docs[0].filename,
      completed: 0,
      failed: 0,
      total: docs.length,
      elapsedMs: 0,
    });

    for (let i = 0; i < docs.length; i++) {
      if (cancelRef.current) {
        notify('warning', 'Extraction cancelled', `Processed ${out.length} of ${docs.length} documents.`);
        setProcessing((p) => ({ ...p, active: false }));
        if (out.length) setRows(out);
        return false;
      }
      const doc = docs[i];
      setProcessing((p) => ({
        ...p,
        stage: 'Identifying requested fields',
        currentDocument: doc.filename,
        elapsedMs: Math.round(performance.now() - t0),
      }));
      try {
        const row = await extractDocumentInBrowser(doc, activeSchema, mode, ollamaUrl, ollamaModel);
        out.push(row);
      } catch {
        failed += 1;
      }
      setProcessing((p) => ({
        ...p,
        stage: 'Validating results',
        completed: out.length,
        failed,
        elapsedMs: Math.round(performance.now() - t0),
      }));
    }

    setProcessing((p) => ({ ...p, stage: 'Preparing spreadsheet', elapsedMs: Math.round(performance.now() - t0) }));
    setRows(out);
    setSelectedRowIds([]);
    setProcessing((p) => ({ ...p, active: false }));
    notify('success', `Extracted ${out.length} record(s) across ${activeSchema.length} field(s)`);
    return true;
  };

  const cancelProcessing = () => {
    cancelRef.current = true;
  };

  const removeDocument = (docId: string) => {
    setDocs((prev) => prev.filter((d) => d.id !== docId));
    setRows((prev) => prev.filter((r) => r.documentId !== docId));
    notify('info', 'Document removed from session');
  };

  const updateCell = (rowId: string, fieldKey: string, value: string | null) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              cells: {
                ...r.cells,
                [fieldKey]: {
                  ...r.cells[fieldKey],
                  value,
                  isEdited: true,
                  reviewStatus: 'approved',
                },
              },
            }
          : r
      )
    );
  };

  const verifyRow = (rowId: string, status: 'approved' | 'needs_review' = 'approved') => {
    const targetRow = rows.find((r) => r.rowId === rowId);
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, reviewStatus: status } : r)));
    if (status === 'approved' && selfTrainEnabled && targetRow) {
      const doc = docs.find((d) => d.id === targetRow.documentId);
      learnFromVerifiedRow(targetRow, fields, doc?.category);
      setLearnedRulesCount(loadLearnedRules().length);
    }
    notify('success', status === 'approved' ? 'Row marked as verified' : 'Row flagged for review');
  };

  const trainFromCurrentResults = () => {
    const verifiedRows = rows.filter((r) => r.reviewStatus === 'approved');
    const sourceRows = verifiedRows.length > 0 ? verifiedRows : rows;
    if (!sourceRows.length) {
      notify('warning', 'No extracted rows available to train from');
      return;
    }
    let learned = 0;
    for (const r of sourceRows) {
      const doc = docs.find((d) => d.id === r.documentId);
      learned += learnFromVerifiedRow(r, fields, doc?.category);
    }
    const total = loadLearnedRules().length;
    setLearnedRulesCount(total);
    notify('success', `Learned ${learned} pattern(s) locally (${total} total rules in browser)`);
  };

  const resetLearnedMemory = () => {
    clearLearnedRules();
    setLearnedRulesCount(0);
    notify('info', 'Local self-training memory cleared');
  };

  const clearAllData = () => {
    setDocs([]);
    setDiscoveredFields([]);
    setUncertainFields([]);
    setRejectedCandidates([]);
    setFields([]);
    setRows([]);
    setSelectedRowIds([]);
    idbClearSession();
    notify('success', 'All session data cleared');
  };

  const applyTemplate = (tpl: LocalTemplate) => {
    const mapped: DiscoveredField[] = tpl.fields.map((f) => ({
      id: crypto.randomUUID(),
      key: f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      displayName: f.name,
      originalLabels: [f.name, ...(f.alternative_labels || [])],
      dataType: f.data_type,
      documentCount: 0,
      totalAnalyzed: docs.length,
      coveragePct: 0,
      isEstimatedCoverage: false,
      sampleValues: [],
      confidence: 100,
      sourceDocs: [],
      category: tpl.category.toLowerCase(),
      selected: true,
    }));
    setDiscoveredFields(mapped);
    setFields(tpl.fields);
    notify('success', `Applied "${tpl.name}" fields`);
  };

  const saveCustomTemplate = (name: string, category: string, description: string, tplFields: SchemaFieldDef[]) => {
    const newTpl: LocalTemplate = {
      id: `tpl-${crypto.randomUUID()}`,
      name,
      category,
      description,
      isBuiltin: false,
      fields: tplFields.map((f) => ({ ...f })),
    };
    setCustomTemplates((prev) => [newTpl, ...prev]);
    notify('success', `Saved template "${name}"`);
  };

  const deleteCustomTemplate = (id: string) => {
    setCustomTemplates((prev) => prev.filter((t) => t.id !== id));
    notify('info', 'Custom template deleted');
  };

  return (
    <BrowserSessionContext.Provider
      value={{
        docs,
        discoveredFields,
        uncertainFields,
        rejectedCandidates,
        setDiscoveredFields,
        fields,
        setFields,
        rows,
        setRows,
        selectedRowIds,
        setSelectedRowIds,
        mode,
        setMode,
        ocrStrategy,
        setOcrStrategy,
        ocrLang,
        setOcrLang,
        uiLang,
        setUiLang,
        t,
        ollamaUrl,
        setOllamaUrl,
        ollamaModel,
        setOllamaModel,
        capabilities,
        refreshCapabilities,
        processing,
        addFiles,
        loadSyntheticMixedSamples,
        reprocessDocument,
        persistSession,
        setPersistSession,
        selfTrainEnabled,
        setSelfTrainEnabled,
        learnedRulesCount,
        trainFromCurrentResults,
        resetLearnedMemory,
        runDiscovery,
        toggleDiscoveredField,
        selectAllDiscovered,
        renameDiscoveredField,
        mergeDiscoveredFields,
        removeDiscoveredField,
        addCustomDiscoveredField,
        reorderDiscoveredField,
        runExtraction,
        cancelProcessing,
        removeDocument,
        updateCell,
        verifyRow,
        clearAllData,
        templates: [...customTemplates, ...BUILTIN_TEMPLATES],
        applyTemplate,
        saveCustomTemplate,
        deleteCustomTemplate,
      }}
    >
      {children}
    </BrowserSessionContext.Provider>
  );
};

export function useBrowserSession() {
  const ctx = useContext(BrowserSessionContext);
  if (!ctx) throw new Error('useBrowserSession must be used inside BrowserSessionProvider');
  return ctx;
}
