import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry, type ColDef } from 'ag-grid-community';
import {
  Check,
  Cpu,
  Download,
  Eraser,
  Eye,
  FileText,
  FileUp,
  Github,
  Info,
  Loader2,
  Moon,
  Plus,
  Server,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  exportRowsInBrowser,
  extractDocumentInBrowser,
  parseBrowserDocument,
  parseNaturalLanguageFields,
  type BrowserDocument,
  type BrowserExtractedCell,
  type BrowserExtractedRow,
} from '../engine/browserExtractor';
import { detectBrowserCapabilities, type ProcessingMode, type ProviderCapabilities } from '../engine/aiProviders';
import { useAuth } from '../hooks/useAuth';
import type { SchemaFieldDef } from '../types';
import { ExtractMeLogo } from './LandingPage';

ModuleRegistry.registerModules([AllCommunityModule]);

const BUILTIN_TEMPLATES: { id: string; name: string; fields: SchemaFieldDef[] }[] = [
  {
    id: 'invoice',
    name: 'Invoice',
    fields: [
      { name: 'Vendor Name', key: 'vendor_name', data_type: 'text', is_required: true, alternative_labels: ['Supplier', 'From', 'Company'] },
      { name: 'Invoice Number', key: 'invoice_number', data_type: 'identifier', is_required: true, alternative_labels: ['Invoice No', 'Inv No', 'Bill No'] },
      { name: 'Invoice Date', key: 'invoice_date', data_type: 'date', is_required: false, alternative_labels: ['Date', 'Bill Date'] },
      { name: 'Tax Amount', key: 'tax_amount', data_type: 'currency', is_required: false, alternative_labels: ['GST', 'VAT', 'Tax'] },
      { name: 'Total Amount', key: 'total_amount', data_type: 'currency', is_required: true, alternative_labels: ['Grand Total', 'Total Payable', 'Total'] },
    ],
  },
  {
    id: 'marksheet',
    name: 'Student Marksheet',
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
    id: 'resume',
    name: 'Resume / CV',
    fields: [
      { name: 'Candidate Name', key: 'candidate_name', data_type: 'text', is_required: true, alternative_labels: ['Name', 'Full Name'] },
      { name: 'Email', key: 'email', data_type: 'email', is_required: true, alternative_labels: ['E-mail'] },
      { name: 'Phone Number', key: 'phone_number', data_type: 'phone', is_required: false, alternative_labels: ['Mobile', 'Contact No', 'Phone'] },
      { name: 'Years Experience', key: 'years_experience', data_type: 'decimal', is_required: false, alternative_labels: ['Experience'] },
      { name: 'Highest Degree', key: 'highest_degree', data_type: 'text', is_required: false, alternative_labels: ['Education', 'Qualification'] },
    ],
  },
];

export const PublicWorkspacePage: React.FC = () => {
  const { darkMode, toggleDarkMode } = useAuth();
  const [docs, setDocs] = useState<BrowserDocument[]>([]);
  const [fields, setFields] = useState<SchemaFieldDef[]>(BUILTIN_TEMPLATES[0].fields);
  const [rows, setRows] = useState<BrowserExtractedRow[]>([]);
  const [mode, setMode] = useState<ProcessingMode>('basic');
  const [ocrLang, setOcrLang] = useState('eng');
  const [ollamaUrl, setOllamaUrl] = useState('http://127.0.0.1:11434');
  const [ollamaModel, setOllamaModel] = useState('qwen2.5:1.5b');
  const [nlPrompt, setNlPrompt] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [caps, setCaps] = useState<ProviderCapabilities | null>(null);
  const [showPrivacyInfo, setShowPrivacyInfo] = useState(false);
  const [selectedCell, setSelectedCell] = useState<{
    row: BrowserExtractedRow;
    fieldKey: string;
    fieldName: string;
    cell: BrowserExtractedCell;
  } | null>(null);
  const [viewPage, setViewPage] = useState(1);

  useEffect(() => {
    detectBrowserCapabilities(ollamaUrl).then((c) => {
      setCaps(c);
      if (c.ollamaAvailable && c.ollamaModels.length > 0 && !c.ollamaModels.includes(ollamaModel)) {
        setOllamaModel(c.ollamaModels[0]);
      }
    });
  }, [ollamaUrl]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return;
    setBusy(true);
    const existingHashes = new Set(docs.map((d) => d.sha256));
    const parsed: BrowserDocument[] = [];
    try {
      for (const file of Array.from(fileList)) {
        const doc = await parseBrowserDocument(file, existingHashes, ocrLang, setStatusMsg);
        existingHashes.add(doc.sha256);
        parsed.push(doc);
      }
      setDocs((prev) => [...prev, ...parsed]);
      setStatusMsg(`Loaded ${parsed.length} document(s) into browser memory.`);
    } catch (err: any) {
      setStatusMsg(`Error reading file: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const loadSyntheticSamples = async () => {
    const sampleInvoice = new File(
      [
        'TAX INVOICE (SYNTHETIC SAMPLE)\nVendor Name: Northwind Industrial Supply\nInvoice Number: INV-2026-041\nInvoice Date: 2026-11-14\nTax Amount: $216.00\nTotal Amount: $1,416.00\n',
      ],
      'SYNTHETIC_INVOICE_01.txt',
      { type: 'text/plain' }
    );
    const sampleInvoice2 = new File(
      [
        'TAX INVOICE (SYNTHETIC SAMPLE)\nSupplier: Apex Logistics Ltd\nInv No: INV-2026-088\nBill Date: 2026-11-18\nGST: $90.00\nGrand Total: $590.00\n',
      ],
      'SYNTHETIC_INVOICE_02.txt',
      { type: 'text/plain' }
    );
    const dt = new DataTransfer();
    dt.items.add(sampleInvoice);
    dt.items.add(sampleInvoice2);
    setFields(BUILTIN_TEMPLATES[0].fields);
    await handleFiles(dt.files);
  };

  const runExtraction = async () => {
    if (!docs.length) return;
    setBusy(true);
    setStatusMsg('Extracting structured fields...');
    try {
      const out: BrowserExtractedRow[] = [];
      for (let i = 0; i < docs.length; i++) {
        setStatusMsg(`Extracting ${docs[i].filename} (${i + 1}/${docs.length})...`);
        const row = await extractDocumentInBrowser(docs[i], fields, mode, ollamaUrl, ollamaModel);
        out.push(row);
      }
      setRows(out);
      setStatusMsg(`Extracted ${out.length} record(s). Click any cell to verify source evidence.`);
    } finally {
      setBusy(false);
    }
  };

  const clearAllData = () => {
    setDocs([]);
    setRows([]);
    setSelectedCell(null);
    setStatusMsg('All session documents and extracted data cleared from browser memory.');
  };

  const gridRows = useMemo(() => {
    return rows.map((r) => {
      const flat: Record<string, any> = {
        _rowId: r.rowId,
        _filename: r.filename,
        _reviewStatus: r.reviewStatus,
        _rawRow: r,
      };
      for (const f of fields) {
        const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        flat[k] = r.cells[k]?.value ?? null;
      }
      return flat;
    });
  }, [rows, fields]);

  const colDefs = useMemo<ColDef[]>(() => {
    const base: ColDef[] = [
      { headerName: '#', valueGetter: (p) => (p.node ? p.node.rowIndex! + 1 : ''), width: 52, pinned: 'left', editable: false },
      { headerName: 'Source File', field: '_filename', width: 175, editable: false },
    ];
    const dyn: ColDef[] = fields.map((f) => {
      const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      return {
        headerName: f.name,
        field: key,
        editable: true,
        sortable: true,
        filter: true,
        resizable: true,
        minWidth: 130,
        cellRenderer: (p: any) => {
          const cell: BrowserExtractedCell | undefined = p.data?._rawRow?.cells?.[key];
          const conf = cell?.confidence;
          const dot =
            p.value === null || p.value === undefined || p.value === ''
              ? 'bg-zinc-300'
              : conf === null || conf === undefined
              ? 'bg-zinc-400'
              : conf >= 90
              ? 'bg-[#16A34A]'
              : conf >= 70
              ? 'bg-[#D97706]'
              : 'bg-[#DC2626]';
          return (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{p.value ?? ''}</span>
              <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} title={conf ? `Confidence: ${conf}%` : 'Missing'} />
            </div>
          );
        },
      };
    });
    return [...base, ...dyn, { headerName: 'Status', field: '_reviewStatus', width: 110, editable: false }];
  }, [fields]);

  const activeDoc = selectedCell ? docs.find((d) => d.id === selectedCell.row.documentId) : null;
  const activePage = activeDoc?.pages.find((p) => p.pageNumber === viewPage) || activeDoc?.pages[0];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FB] text-[#18181B] dark:bg-zinc-950 dark:text-zinc-100">
      {/* Clean Public Utility Header */}
      <header className="border-b border-[#E4E4E7] bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-2 font-semibold">
              <ExtractMeLogo className="w-6 h-6" />
              <span className="text-sm">ExtractMe</span>
            </Link>
            <span className="hidden rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-[#166534] sm:inline-flex items-center gap-1 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
              <ShieldCheck className="h-3 w-3" /> 100% Local Browser Processing · Zero Server Upload
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={() => setShowPrivacyInfo((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-2.5 py-1.5 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Info className="h-3.5 w-3.5" /> Privacy
            </button>
            <Link
              to="/app"
              className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-2.5 py-1.5 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              title="Optional self-hosted backend workspace"
            >
              <Server className="h-3.5 w-3.5" /> Self-Hosted Server
            </Link>
            <a
              href="https://github.com/azrotixmedia/extractme"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-2.5 py-1.5 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Github className="h-3.5 w-3.5" /> GitHub
            </a>
            <button
              onClick={clearAllData}
              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 font-medium text-[#DC2626] hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40"
            >
              <Eraser className="h-3.5 w-3.5" /> Clear All Data
            </button>
            <button
              onClick={toggleDarkMode}
              className="rounded-md p-1.5 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-zinc-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {showPrivacyInfo && (
        <div className="border-b border-[#E4E4E7] bg-white px-4 py-3 text-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>Privacy Guarantee:</strong> Documents uploaded here stay in your browser&apos;s RAM only. Nothing is sent to any external server, no analytics scripts run, and closing the tab or clicking <em>Clear All Data</em> erases everything.
            </div>
            <button onClick={() => setShowPrivacyInfo(false)} className="text-[#166534] font-medium hover:underline">Dismiss</button>
          </div>
        </div>
      )}

      {/* Main Utility Body */}
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 space-y-4">
        {/* Controls Row: Upload + Mode + Schema */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Upload Box */}
          <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between mb-2">
              <h1 className="text-sm font-semibold">1. Upload Documents</h1>
              <button
                onClick={loadSyntheticSamples}
                className="text-xs font-medium text-[#166534] hover:underline dark:text-emerald-400"
              >
                Load Synthetic Samples
              </button>
            </div>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFiles(e.dataTransfer.files);
              }}
              className="flex flex-col items-center justify-center rounded-md border-2 border-dashed border-[#E4E4E7] bg-[#F8F9FB] p-5 text-center dark:border-zinc-700 dark:bg-zinc-950"
            >
              <FileUp className="h-6 w-6 text-[#166534] dark:text-emerald-400" />
              <p className="mt-1.5 text-xs font-medium">Drop PDF, PNG, JPG, WEBP, DOCX, or TXT</p>
              <label className="mt-2.5 cursor-pointer rounded-md bg-[#166534] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#14532D]">
                Choose Files
                <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt" className="hidden" onChange={(e) => handleFiles(e.target.files)} />
              </label>
            </div>

            {docs.length > 0 && (
              <div className="mt-3 max-h-28 overflow-y-auto divide-y divide-[#E4E4E7] rounded border border-[#E4E4E7] text-xs dark:border-zinc-800 dark:divide-zinc-800">
                {docs.map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-2.5 py-1.5">
                    <span className="truncate font-medium">
                      {d.filename}{' '}
                      {d.isDuplicate && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">Duplicate</span>}
                    </span>
                    <span className="text-[11px] text-[#71717A]">{d.pages.length} pg</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Schema & Processing Mode */}
          <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">2. Extraction Columns &amp; Engine</h2>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-[#71717A]">Templates:</span>
                {BUILTIN_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setFields(t.fields)}
                    className="rounded border border-[#E4E4E7] px-2 py-0.5 hover:border-[#166534] dark:border-zinc-700"
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Natural Language Quick Parser */}
            <div className="flex gap-2">
              <input
                value={nlPrompt}
                onChange={(e) => setNlPrompt(e.target.value)}
                placeholder="Or describe columns in plain English (e.g. Extract student name, roll no, total marks, percentage)..."
                className="flex-1 rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
              />
              <button
                onClick={() => {
                  const parsed = parseNaturalLanguageFields(nlPrompt);
                  if (parsed.length) setFields(parsed);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <Sparkles className="h-3.5 w-3.5" /> Parse Fields
              </button>
            </div>

            {/* Editable Field Pills */}
            <div className="flex flex-wrap gap-1.5">
              {fields.map((f, idx) => (
                <div key={idx} className="inline-flex items-center gap-1.5 rounded border border-[#E4E4E7] bg-[#F8F9FB] px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950">
                  <input
                    value={f.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFields((prev) => prev.map((it, i) => (i === idx ? { ...it, name: val, key: undefined } : it)));
                    }}
                    className="w-28 bg-transparent font-medium outline-none"
                  />
                  <button
                    onClick={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-[#71717A] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <button
                onClick={() => setFields((prev) => [...prev, { name: 'New Column', data_type: 'text', is_required: false, alternative_labels: [] }])}
                className="inline-flex items-center gap-1 rounded border border-dashed border-[#E4E4E7] px-2 py-1 text-xs text-[#71717A] hover:text-[#18181B] dark:border-zinc-700"
              >
                <Plus className="h-3 w-3" /> Add Column
              </button>
            </div>

            {/* Processing Mode & Run */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] pt-3 text-xs dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5 text-[#166534]" />
                  <span>Mode:</span>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as ProcessingMode)}
                    className="rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="basic">Basic (OCR + Rules — Offline)</option>
                    <option value="browser_ai">Browser AI ({caps?.webgpu ? 'WebGPU Ready' : 'WASM'})</option>
                    <option value="local_ollama">
                      Local AI (Ollama {caps?.ollamaAvailable ? 'Connected' : 'Not Detected'})
                    </option>
                  </select>
                </label>

                <label className="flex items-center gap-1.5">
                  <span>OCR Lang:</span>
                  <select
                    value={ocrLang}
                    onChange={(e) => setOcrLang(e.target.value)}
                    className="rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="eng">English</option>
                    <option value="hin">Hindi</option>
                    <option value="eng+hin">English + Hindi</option>
                  </select>
                </label>
              </div>

              <button
                onClick={runExtraction}
                disabled={busy || docs.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-4 py-1.5 font-medium text-white hover:bg-[#14532D] disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                Extract Data ({docs.length})
              </button>
            </div>
            {statusMsg && <div className="text-[11px] text-[#71717A]">{statusMsg}</div>}
          </div>
        </div>

        {/* Spreadsheet + Evidence Viewer */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12" style={{ minHeight: '420px' }}>
          <div className="flex flex-col rounded-lg border border-[#E4E4E7] bg-white lg:col-span-8 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] px-3 py-2 dark:border-zinc-800">
              <span className="text-xs font-semibold">Editable Spreadsheet ({rows.length} rows)</span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  disabled={!rows.length}
                  onClick={() => exportRowsInBrowser(rows, fields, 'xlsx')}
                  className="inline-flex items-center gap-1 rounded bg-[#166534] px-2.5 py-1 font-medium text-white hover:bg-[#14532D] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" /> Export XLSX
                </button>
                <button
                  disabled={!rows.length}
                  onClick={() => exportRowsInBrowser(rows, fields, 'csv')}
                  className="rounded border border-[#E4E4E7] px-2.5 py-1 hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700"
                >
                  CSV
                </button>
                <button
                  disabled={!rows.length}
                  onClick={() => exportRowsInBrowser(rows, fields, 'json')}
                  className="rounded border border-[#E4E4E7] px-2.5 py-1 hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700"
                >
                  JSON
                </button>
              </div>
            </div>
            <div className="flex-1 w-full min-h-[360px]">
              <AgGridReact
                rowData={gridRows}
                columnDefs={colDefs}
                stopEditingWhenCellsLoseFocus={true}
                rowHeight={34}
                headerHeight={36}
                onCellValueChanged={(e) => {
                  const key = e.colDef.field;
                  if (!key || key.startsWith('_')) return;
                  setRows((prev) =>
                    prev.map((r) =>
                      r.rowId === e.data._rowId
                        ? {
                            ...r,
                            cells: {
                              ...r.cells,
                              [key]: {
                                ...r.cells[key],
                                value: e.newValue === '' ? null : String(e.newValue ?? ''),
                                isEdited: true,
                                reviewStatus: 'approved',
                              },
                            },
                          }
                        : r
                    )
                  );
                }}
                onCellClicked={(e) => {
                  const key = e.colDef.field;
                  if (!key || key.startsWith('_')) return;
                  const rawRow: BrowserExtractedRow = e.data._rawRow;
                  const cell = rawRow.cells[key];
                  if (cell) {
                    setSelectedCell({ row: rawRow, fieldKey: key, fieldName: e.colDef.headerName || key, cell });
                    setViewPage(cell.pageNumber || 1);
                  }
                }}
              />
            </div>
          </div>

          <div className="flex flex-col rounded-lg border border-[#E4E4E7] bg-white lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-[#E4E4E7] px-3 py-2 dark:border-zinc-800">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Eye className="h-3.5 w-3.5 text-[#166534]" /> Source Evidence
              </span>
              {selectedCell && (
                <button
                  onClick={() =>
                    setRows((prev) =>
                      prev.map((r) => (r.rowId === selectedCell.row.rowId ? { ...r, reviewStatus: 'approved' } : r))
                    )
                  }
                  className="inline-flex items-center gap-1 rounded bg-[#166534] px-2 py-0.5 text-[11px] font-medium text-white"
                >
                  <Check className="h-3 w-3" /> Verify Row
                </button>
              )}
            </div>
            {!selectedCell ? (
              <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-[#71717A]">
                Click any extracted cell to inspect its source document, page preview, and confidence score.
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                <div className="rounded border border-[#E4E4E7] bg-[#F8F9FB] p-2.5 space-y-1 dark:border-zinc-800 dark:bg-zinc-950">
                  <div><span className="text-[#71717A]">Field:</span> <strong>{selectedCell.fieldName}</strong></div>
                  <div><span className="text-[#71717A]">Value:</span> {selectedCell.cell.value ?? 'null (not found)'}</div>
                  <div><span className="text-[#71717A]">Confidence:</span> {selectedCell.cell.confidence ? `${selectedCell.cell.confidence}%` : 'N/A'} ({selectedCell.cell.method})</div>
                </div>
                {selectedCell.cell.rawSourceText && (
                  <div className="rounded border border-emerald-200 bg-emerald-50/70 p-2.5 font-mono text-[11px] dark:border-emerald-900 dark:bg-emerald-950/30">
                    {selectedCell.cell.rawSourceText}
                  </div>
                )}
                {activePage?.previewDataUrl ? (
                  <img src={activePage.previewDataUrl} alt="Document page preview" className="w-full rounded border border-[#E4E4E7] dark:border-zinc-800" />
                ) : (
                  activePage?.text && (
                    <pre className="whitespace-pre-wrap rounded border border-[#E4E4E7] bg-[#F8F9FB] p-2.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-950">
                      {activePage.text.slice(0, 1500)}
                    </pre>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="border-t border-[#E4E4E7] bg-white px-4 py-3 text-xs text-[#71717A] dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span>ExtractMe — Free &amp; Open-Source Document Intelligence (AGPL-3.0)</span>
          <div className="flex items-center gap-4">
            <a href="https://github.com/azrotixmedia/extractme/issues" target="_blank" rel="noreferrer" className="hover:underline">Report Issue</a>
            <a href="https://github.com/azrotixmedia/extractme/blob/main/CONTRIBUTING.md" target="_blank" rel="noreferrer" className="hover:underline">Contribute</a>
          </div>
        </div>
      </footer>
    </div>
  );
};
