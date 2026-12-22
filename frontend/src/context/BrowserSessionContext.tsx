import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  extractDocumentInBrowser,
  parseBrowserDocument,
  type BrowserDocument,
  type BrowserExtractedRow,
} from '../engine/browserExtractor';
import { detectBrowserCapabilities, type ProcessingMode, type ProviderCapabilities } from '../engine/aiProviders';
import { useToast } from '../components/Toast';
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
  {
    id: 'tpl-receipt',
    name: 'Receipt',
    category: 'Finance',
    description: 'Merchant, receipt number, transaction date, payment mode, and total.',
    isBuiltin: true,
    fields: [
      { name: 'Merchant Name', key: 'merchant_name', data_type: 'text', is_required: true, alternative_labels: ['Store', 'Vendor', 'Paid To'] },
      { name: 'Receipt Number', key: 'receipt_number', data_type: 'identifier', is_required: false, alternative_labels: ['Receipt No', 'Txn ID'] },
      { name: 'Transaction Date', key: 'transaction_date', data_type: 'date', is_required: true, alternative_labels: ['Date', 'Paid On'] },
      { name: 'Total Paid', key: 'total_paid', data_type: 'currency', is_required: true, alternative_labels: ['Amount', 'Total'] },
    ],
  },
];

export type ProcessingStage =
  | 'Reading documents'
  | 'Detecting document type'
  | 'Extracting text'
  | 'Running OCR'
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
  fields: SchemaFieldDef[];
  setFields: React.Dispatch<React.SetStateAction<SchemaFieldDef[]>>;
  rows: BrowserExtractedRow[];
  setRows: React.Dispatch<React.SetStateAction<BrowserExtractedRow[]>>;
  selectedRowIds: string[];
  setSelectedRowIds: React.Dispatch<React.SetStateAction<string[]>>;
  mode: ProcessingMode;
  setMode: (m: ProcessingMode) => void;
  ocrLang: string;
  setOcrLang: (l: string) => void;
  ollamaUrl: string;
  setOllamaUrl: (u: string) => void;
  ollamaModel: string;
  setOllamaModel: (m: string) => void;
  capabilities: ProviderCapabilities | null;
  refreshCapabilities: () => Promise<void>;
  processing: ProcessingState;
  addFiles: (files: FileList | File[]) => Promise<void>;
  loadSyntheticSamples: () => Promise<void>;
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
  const [fields, setFields] = useState<SchemaFieldDef[]>(BUILTIN_TEMPLATES[0].fields);
  const [rows, setRows] = useState<BrowserExtractedRow[]>([]);
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [mode, setMode] = useState<ProcessingMode>('basic');
  const [ocrLang, setOcrLang] = useState('eng');
  const [ollamaUrl, setOllamaUrl] = useState('http://127.0.0.1:11434');
  const [ollamaModel, setOllamaModel] = useState('qwen2.5:1.5b');
  const [capabilities, setCapabilities] = useState<ProviderCapabilities | null>(null);
  const [customTemplates, setCustomTemplates] = useState<LocalTemplate[]>([]);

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

  const addFiles = async (fileInput: FileList | File[]) => {
    const arr = Array.from(fileInput);
    if (!arr.length) return;
    cancelRef.current = false;
    const t0 = performance.now();
    setProcessing({
      active: true,
      stage: 'Reading documents',
      currentDocument: arr[0].name,
      completed: 0,
      failed: 0,
      total: arr.length,
      elapsedMs: 0,
    });

    const existingHashes = new Set(docs.map((d) => d.sha256));
    const added: BrowserDocument[] = [];
    let failed = 0;

    for (let i = 0; i < arr.length; i++) {
      if (cancelRef.current) break;
      const f = arr[i];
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
        });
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

    setDocs((prev) => [...prev, ...added]);
    setProcessing((p) => ({ ...p, active: false }));

    if (added.length) {
      notify('success', `Loaded ${added.length} document(s)`, 'Stored in browser RAM only.');
    }
    if (failed) {
      notify('error', `${failed} file(s) could not be read`, 'Ensure files are valid PDF, image, DOCX, or TXT.');
    }
  };

  const loadSyntheticSamples = async () => {
    const f1 = new File(
      [
        'TAX INVOICE (SYNTHETIC SAMPLE)\nVendor Name: Northwind Industrial Supply\nInvoice Number: INV-2026-041\nInvoice Date: 2026-11-14\nTax Amount: $216.00\nTotal Amount: $1,416.00\n',
      ],
      'SYNTHETIC_INVOICE_01.txt',
      { type: 'text/plain' }
    );
    const f2 = new File(
      [
        'TAX INVOICE (SYNTHETIC SAMPLE)\nSupplier: Apex Logistics Ltd\nInv No: INV-2026-088\nBill Date: 2026-11-18\nGST: $90.00\nGrand Total: $590.00\n',
      ],
      'SYNTHETIC_INVOICE_02.txt',
      { type: 'text/plain' }
    );
    setFields(BUILTIN_TEMPLATES[0].fields);
    await addFiles([f1, f2]);
  };

  const runExtraction = async (): Promise<boolean> => {
    if (!docs.length) {
      notify('warning', 'No documents loaded', 'Upload documents or load synthetic samples first.');
      return false;
    }
    cancelRef.current = false;
    const t0 = performance.now();
    const out: BrowserExtractedRow[] = [];
    let failed = 0;

    setProcessing({
      active: true,
      stage: 'Detecting document type',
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
        const row = await extractDocumentInBrowser(doc, fields, mode, ollamaUrl, ollamaModel);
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
    notify('success', `Extracted ${out.length} record(s)`, 'Open the Spreadsheet tab to inspect and export.');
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
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, reviewStatus: status } : r)));
    notify('success', status === 'approved' ? 'Row marked as verified' : 'Row flagged for review');
  };

  const clearAllData = () => {
    setDocs([]);
    setRows([]);
    setSelectedRowIds([]);
    notify('success', 'All session data cleared', 'Documents and extracted rows were wiped from browser memory.');
  };

  const applyTemplate = (tpl: LocalTemplate) => {
    setFields(tpl.fields.map((f) => ({ ...f })));
    notify('success', `Applied "${tpl.name}" template`);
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
        fields,
        setFields,
        rows,
        setRows,
        selectedRowIds,
        setSelectedRowIds,
        mode,
        setMode,
        ocrLang,
        setOcrLang,
        ollamaUrl,
        setOllamaUrl,
        ollamaModel,
        setOllamaModel,
        capabilities,
        refreshCapabilities,
        processing,
        addFiles,
        loadSyntheticSamples,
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
