import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitMerge,
  Globe,
  HelpCircle,
  LayoutGrid,
  Loader2,
  type LucideIcon,
  Moon,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useBrowserSession } from '../context/BrowserSessionContext';
import {
  buildExactLayoutGrid,
  detectDocumentFlags,
  extractRepeatingTableRows,
  sanitizeSpreadsheetValue,
  type BrowserDocument,
  type BrowserExtractedCell,
  type BrowserExtractedRow,
  type OcrStrategy,
} from '../engine/browserExtractor';
import type { DiscoveredField } from '../engine/fieldDiscovery';
import type { ProcessingMode } from '../engine/aiProviders';
import { findCrossLangConcept } from '../engine/multilingual';
import { useToast } from '../components/Toast';
import type { SchemaFieldDef } from '../types';
import {
  CorbelSheet,
  Count,
  EXPO,
  Land,
  PalettePicker,
  PillTabs,
  RiseTitle,
  Segmented,
  Switch,
  type CorbelPalette,
  type CorbelTheme,
} from '../components/ui/corbel-primitives';

export type ExtractMeTab =
  | 'overview'
  | 'documents'
  | 'discover'
  | 'extraction'
  | 'results'
  | 'downloads'
  | 'settings'
  | 'help';

const DOCK_ITEMS: { id: ExtractMeTab; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'discover', label: 'Discover Fields', icon: Sparkles },
  { id: 'extraction', label: 'Extraction', icon: Cpu },
  { id: 'results', label: 'Results', icon: Table2 },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help', icon: HelpCircle },
];

const PRIMARY_PILL_TABS: ExtractMeTab[] = ['overview', 'documents', 'discover', 'extraction', 'results', 'downloads'];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const ExtractMeMark: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <path d="M9 4H5a1 1 0 0 0-1 1v4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M27 4h4a1 1 0 0 1 1 1v4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M9 32H5a1 1 0 0 1-1-1v-4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M27 32h4a1 1 0 0 0 1-1v-4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    <line x1="10" y1="12" x2="24" y2="12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <line x1="10" y1="18" x2="21" y2="18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <line x1="10" y1="24" x2="16" y2="24" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M19 23l3 3 6-6" stroke="var(--cb-primary)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ExtractMeApp: React.FC<{ initialTab?: ExtractMeTab }> = ({ initialTab = 'overview' }) => {
  const {
    docs,
    discoveredFields,
    uncertainFields,
    rejectedCandidates,
    fields,
    rows,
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
    templates,
    applyTemplate,
    saveCustomTemplate,
    deleteCustomTemplate,
  } = useBrowserSession();

  const { notify } = useToast();

  // Corbel Theme & Palette state
  const [theme, setTheme] = useState<CorbelTheme>(() => {
    const saved = localStorage.getItem('extractme_cb_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [palette, setPalette] = useState<CorbelPalette>(() => {
    const saved = localStorage.getItem('extractme_cb_palette');
    if (saved === 'pastel' || saved === 'ocean' || saved === 'sage' || saved === 'mono') return saved;
    return 'mono';
  });

  useEffect(() => {
    localStorage.setItem('extractme_cb_theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  useEffect(() => {
    localStorage.setItem('extractme_cb_palette', palette);
  }, [palette]);

  const [tab, setTab] = useState<ExtractMeTab>(initialTab);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [pwaPrompt, setPwaPrompt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setPwaPrompt(e as unknown as { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> });
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  // Upload & Drag state
  const [dragActive, setDragActive] = useState(false);
  const [autoExtractOnUpload, setAutoExtractOnUpload] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Documents search & preview sheet
  const [docSearch, setDocSearch] = useState('');
  const [previewDoc, setPreviewDoc] = useState<BrowserDocument | null>(null);

  // Discovery controls
  const [fieldSearch, setFieldSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedForMerge, setSelectedForMerge] = useState<string[]>([]);
  const [mergeSheetOpen, setMergeSheetOpen] = useState(false);
  const [mergeNameDraft, setMergeNameDraft] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [customFieldName, setCustomFieldName] = useState('');
  const [customFieldType, setCustomFieldType] = useState<SchemaFieldDef['data_type']>('text');
  const [nlPrompt, setNlPrompt] = useState('');
  const [showUncertain, setShowUncertain] = useState(false);
  const [showRejected, setShowRejected] = useState(false);
  const [saveTplOpen, setSaveTplOpen] = useState(false);
  const [tplNameDraft, setTplNameDraft] = useState('');
  const [tplDescDraft, setTplDescDraft] = useState('');

  // Results & Verification sheet
  const [resultSearch, setResultSearch] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'review' | 'approved'>('all');
  const [resultView, setResultView] = useState<'table' | 'cards' | 'asis'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'cards' : 'table'
  );
  const [asIsGrids, setAsIsGrids] = useState<Record<string, string[][]>>({});
  const [activeAsIsDocId, setActiveAsIsDocId] = useState<string>('');
  const [rankByScore, setRankByScore] = useState(false);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [inlineEditCell, setInlineEditCell] = useState<{ rowId: string; key: string } | null>(null);
  const [inlineDraft, setInlineDraft] = useState('');
  const [inspectCell, setInspectCell] = useState<{
    row: BrowserExtractedRow;
    field: SchemaFieldDef;
    cell: BrowserExtractedCell;
  } | null>(null);
  const [inspectDraft, setInspectDraft] = useState('');

  const navigateInspectRow = useCallback(
    (dir: 'prev' | 'next' | 'next_unverified') => {
      if (!inspectCell || rows.length === 0) return;
      const curIdx = rows.findIndex((r) => r.rowId === inspectCell.row.rowId);
      if (curIdx === -1) return;
      let targetRow: BrowserExtractedRow | undefined;
      if (dir === 'prev') {
        targetRow = rows[(curIdx - 1 + rows.length) % rows.length];
      } else if (dir === 'next') {
        targetRow = rows[(curIdx + 1) % rows.length];
      } else {
        targetRow =
          rows.slice(curIdx + 1).find((r) => r.reviewStatus !== 'approved') ||
          rows.slice(0, curIdx).find((r) => r.reviewStatus !== 'approved');
      }
      if (!targetRow) {
        setInspectCell(null);
        notify('success', 'All rows verified');
        return;
      }
      const key = inspectCell.field.key || inspectCell.field.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const nextCell = targetRow.cells[key];
      if (!nextCell) return;
      setInspectCell({ row: targetRow, field: inspectCell.field, cell: nextCell });
      setInspectDraft(nextCell.value ?? '');
    },
    [inspectCell, rows, notify]
  );

  // Export settings
  const [exportFormat, setExportFormat] = useState<'xlsx' | 'csv' | 'json'>('xlsx');
  const [exportScope, setExportScope] = useState<'all' | 'selected' | 'report'>('all');
  const [exportFilename, setExportFilename] = useState(() => `extractme_${new Date().toISOString().slice(0, 10)}`);
  const [exportSheetName, setExportSheetName] = useState('Extracted Data');
  const [exportIncludeSource, setExportIncludeSource] = useState(true);
  const [exportIncludeConf, setExportIncludeConf] = useState(false);
  const [exportOnlyVerified, setExportOnlyVerified] = useState(false);
  const [exportSelectedCols, setExportSelectedCols] = useState<string[]>([]);
  const [exportHeadingLang, setExportHeadingLang] = useState<'original' | 'en' | 'hi' | 'bilingual'>('original');
  const [lastExport, setLastExport] = useState<{ name: string; count: number } | null>(null);

  useEffect(() => {
    const keys = fields.map((f) => f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
    setExportSelectedCols(keys);
  }, [fields]);

  // Theme switch with View Transitions circle wipe when supported
  const toggleTheme = useCallback(
    (e?: React.MouseEvent<HTMLElement>) => {
      const next: CorbelTheme = theme === 'light' ? 'dark' : 'light';
      const docWithVT = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
      if (!docWithVT.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setTheme(next);
        return;
      }
      const x = e ? e.clientX : window.innerWidth / 2;
      const y = e ? e.clientY : window.innerHeight / 2;
      const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      const transition = docWithVT.startViewTransition(() => setTheme(next));
      transition.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
          { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      });
    },
    [theme]
  );

  // Computed metrics
  const selectedFieldCount = useMemo(() => discoveredFields.filter((f) => f.selected).length, [discoveredFields]);
  const reviewNeededCount = useMemo(
    () => rows.filter((r) => r.reviewStatus !== 'approved').length,
    [rows]
  );

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (d) =>
        d.filename.toLowerCase().includes(q) ||
        (d.category || '').toLowerCase().includes(q) ||
        (d.relativePath || '').toLowerCase().includes(q)
    );
  }, [docs, docSearch]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    discoveredFields.forEach((f) => {
      if (f.category) set.add(f.category);
    });
    return ['all', ...Array.from(set)];
  }, [discoveredFields]);

  const filteredFields = useMemo(() => {
    const q = fieldSearch.trim().toLowerCase();
    return discoveredFields.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        f.displayName.toLowerCase().includes(q) ||
        f.originalLabels.some((l) => l.toLowerCase().includes(q)) ||
        f.sampleValues.some((v) => v.toLowerCase().includes(q))
      );
    });
  }, [discoveredFields, fieldSearch, categoryFilter]);

  const docFlagsMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof detectDocumentFlags>> = {};
    docs.forEach((d) => {
      map[d.id] = detectDocumentFlags(d);
    });
    return map;
  }, [docs]);

  const getRowScore = useCallback((r: BrowserExtractedRow) => {
    const priorityKeys = ['final_cgpa', 'cgpa', 'percentage', 'marks_obt', 'total_amount', 'obtained_marks'];
    for (const pk of priorityKeys) {
      const cell = Object.entries(r.cells).find(([k]) => k.includes(pk))?.[1];
      if (cell?.value) {
        const num = parseFloat(cell.value.replace(/[^0-9.]/g, ''));
        if (!Number.isNaN(num)) return num;
      }
    }
    return -1;
  }, []);

  const filteredRows = useMemo(() => {
    const q = resultSearch.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (resultFilter === 'review' && r.reviewStatus === 'approved') return false;
      if (resultFilter === 'approved' && r.reviewStatus !== 'approved') return false;
      if (!q) return true;
      if (r.filename.toLowerCase().includes(q)) return true;
      return Object.values(r.cells).some((c) => (c.value || '').toLowerCase().includes(q));
    });
    if (rankByScore) {
      return [...list].sort((a, b) => getRowScore(b) - getRowScore(a));
    }
    return list;
  }, [rows, resultSearch, resultFilter, rankByScore, getRowScore]);

  const duplicateValuesByField = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    fields
      .filter((f) => f.data_type === 'identifier' || f.data_type === 'email')
      .forEach((f) => {
        const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        const seen = new Set<string>();
        const dups = new Set<string>();
        rows.forEach((r) => {
          const val = (r.cells[key]?.value || '').trim().toLowerCase();
          if (!val) return;
          if (seen.has(val)) dups.add(val);
          seen.add(val);
        });
        if (dups.size > 0) map[key] = dups;
      });
    return map;
  }, [rows, fields]);

  // Upload handlers
  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const extracted = await addFiles(Array.from(fileList), true, autoExtractOnUpload);
    if (extracted) setTab('results');
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const extracted = await addFiles(Array.from(e.dataTransfer.files), true, autoExtractOnUpload);
      if (extracted) setTab('results');
    }
  };

  const handleStartExtraction = async () => {
    await runExtraction();
    setTab('results');
  };

  const repeatingTable = useMemo(() => {
    const allRows: Array<Record<string, string>> = [];
    let headers: string[] = [];
    for (const d of docs) {
      const res = extractRepeatingTableRows(d);
      if (res.rows.length > 0) {
        if (!headers.length) headers = res.headers;
        allRows.push(...res.rows);
      }
    }
    return { headers, rows: allRows };
  }, [docs]);

  const handleApplyNlPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = nlPrompt
      .replace(/^(extract|find|get|pull)\s+/i, '')
      .replace(/\s+from\s+every\s+.*$/i, '')
      .trim();
    if (!raw) return;
    const requested = raw
      .split(/,|\band\b|और/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (!requested.length) return;

    let addedCount = 0;
    let matchedCount = 0;
    requested.forEach((reqName) => {
      const normReq = reqName.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, '');
      const existing = discoveredFields.find(
        (df) =>
          df.displayName.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, '') === normReq ||
          df.originalLabels.some((l) => l.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, '') === normReq)
      );
      if (existing) {
        if (!existing.selected) toggleDiscoveredField(existing.id);
        matchedCount += 1;
      } else {
        const lower = reqName.toLowerCase();
        const inferredType: SchemaFieldDef['data_type'] = lower.includes('email')
          ? 'email'
          : lower.includes('date') || lower.includes('dob')
            ? 'date'
            : lower.includes('percent') || lower.includes('%')
              ? 'percentage'
              : lower.includes('reg') || lower.includes('id') || lower.includes('no')
                ? 'identifier'
                : lower.includes('marks') || lower.includes('cgpa') || lower.includes('sgpa') || lower.includes('credit')
                  ? 'decimal'
                  : 'text';
        addCustomDiscoveredField(reqName, inferredType);
        addedCount += 1;
      }
    });
    setNlPrompt('');
    notify('success', `Prompt applied: ${matchedCount} matched, ${addedCount} added`);
  };

  const activeAsIsDoc = useMemo(
    () => docs.find((d) => d.id === activeAsIsDocId) || docs[0] || null,
    [docs, activeAsIsDocId]
  );

  const activeAsIsGrid = useMemo(() => {
    if (!activeAsIsDoc) return [];
    return asIsGrids[activeAsIsDoc.id] || buildExactLayoutGrid(activeAsIsDoc);
  }, [activeAsIsDoc, asIsGrids]);

  const updateAsIsCell = (docId: string, rIdx: number, cIdx: number, value: string) => {
    setAsIsGrids((prev) => {
      const doc = docs.find((d) => d.id === docId);
      const base = prev[docId] || (doc ? buildExactLayoutGrid(doc) : []);
      const next = base.map((row, ri) => (ri === rIdx ? row.map((c, ci) => (ci === cIdx ? value : c)) : row));
      return { ...prev, [docId]: next };
    });
  };

  const buildAsIsWorksheet = (doc: BrowserDocument) => {
    const grid = asIsGrids[doc.id] || buildExactLayoutGrid(doc);
    const safeGrid: Array<Array<string | number>> = grid.map((row) =>
      row.map((cell) => {
        const s = sanitizeSpreadsheetValue(cell);
        return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s;
      })
    );
    const ws = XLSX.utils.aoa_to_sheet(safeGrid);
    // Inject live =SUM(...) formula for horizontal matrix total rows (Marks Obt., Full Marks, SGP, Total Credit)
    safeGrid.forEach((row, rIdx) => {
      const label = String(row[0] || '');
      if (/^(marks\s*obt|full\s*marks|sgp|total\s*credit)/i.test(label)) {
        const numCols = row.slice(1).filter((v) => typeof v === 'number');
        if (numCols.length >= 4) {
          const lastColIdx = numCols.length;
          const startRef = XLSX.utils.encode_cell({ r: rIdx, c: 1 });
          const endRef = XLSX.utils.encode_cell({ r: rIdx, c: lastColIdx - 1 });
          const totalRef = XLSX.utils.encode_cell({ r: rIdx, c: lastColIdx });
          ws[totalRef] = { t: 'n', f: `SUM(${startRef}:${endRef})`, v: Number(row[lastColIdx]) || 0 };
        }
      }
    });
    const colCount = safeGrid[0]?.length || 1;
    ws['!cols'] = Array.from({ length: colCount }, (_, ci) => {
      const maxLen = safeGrid.reduce((m, r) => Math.max(m, String(r[ci] || '').length), 8);
      return { wch: Math.min(42, maxLen + 3) };
    });
    return ws;
  };

  const handleExportAsIsExcel = (doc: BrowserDocument) => {
    try {
      const ws = buildAsIsWorksheet(doc);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'As-Is Layout');
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const baseName = doc.filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
      triggerBlobDownload(blob, `${baseName}_as_is_editable.xlsx`);
      notify('success', `Downloaded editable As-Is Excel with live formulas for ${doc.filename}`);
    } catch (err) {
      notify('error', 'Failed to export As-Is Excel', err instanceof Error ? err.message : 'Unknown export error');
    }
  };

  const handlePrintAsIsPdf = (doc: BrowserDocument) => {
    try {
      const grid = asIsGrids[doc.id] || buildExactLayoutGrid(doc);
      const win = window.open('', '_blank', 'width=1024,height=768');
      if (!win) {
        notify('warning', 'Pop-up blocked — allow pop-ups to print or save as PDF');
        return;
      }
      const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const tableHtml = grid
        .map(
          (r) =>
            `<tr>${r
              .map((c) => `<td>${esc(c)}</td>`)
              .join('')}</tr>`
        )
        .join('');
      win.document.write(`<!doctype html><html><head><title>${esc(doc.filename)} — ExtractMe</title>
        <style>body{font-family:system-ui,sans-serif;padding:20px;color:#111}h2{font-size:15px;margin:0 0 12px}table{border-collapse:collapse;width:100%;font-size:11px}td{border:1px solid #d4d4d8;padding:4px 6px}@media print{button{display:none}}</style>
        </head><body><h2>${esc(doc.filename)} — ExtractMe Edited Sheet</h2><button onclick="window.print()" style="margin-bottom:12px;padding:6px 14px;">Print / Save PDF</button><table>${tableHtml}</table><script>setTimeout(()=>window.print(),300);</script></body></html>`);
      win.document.close();
    } catch (err) {
      notify('error', 'Print preview failed', err instanceof Error ? err.message : 'Unable to open print dialog');
    }
  };

  const buildTableRowsWorksheet = () => {
    const safeRows = repeatingTable.rows.map((r) => {
      const out: Record<string, string | number> = {};
      Object.entries(r).forEach(([k, v]) => {
        const s = sanitizeSpreadsheetValue(v);
        out[k] = ['FM', 'IA', 'ESE', 'MO', 'Credit'].includes(k) && /^\d+(\.\d+)?$/.test(s) ? Number(s) : s;
      });
      return out;
    });
    const ws = XLSX.utils.json_to_sheet(safeRows);
    const n = safeRows.length;
    if (n > 0) {
      const headers = Object.keys(safeRows[0]);
      const totalRowIdx = n + 1;
      headers.forEach((h, ci) => {
        const cellRef = XLSX.utils.encode_cell({ r: totalRowIdx, c: ci });
        if (ci === 0) {
          ws[cellRef] = { t: 's', v: 'TOTAL' };
        } else if (['FM', 'IA', 'ESE', 'MO', 'Credit'].includes(h)) {
          const colLet = XLSX.utils.encode_col(ci);
          ws[cellRef] = { t: 'n', f: `SUM(${colLet}2:${colLet}${n + 1})`, v: 0 };
        }
      });
      const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
      range.e.r = totalRowIdx;
      ws['!ref'] = XLSX.utils.encode_range(range);
    }
    return ws;
  };

  const handleExportRepeatingTable = () => {
    if (!repeatingTable.rows.length) return;
    try {
      const ws = buildTableRowsWorksheet();
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Table Rows');
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      triggerBlobDownload(blob, `extractme_table_rows_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('success', `Exported ${repeatingTable.rows.length} rows with live =SUM() formulas`);
    } catch (err) {
      notify('error', 'Failed to export table rows', err instanceof Error ? err.message : 'Unknown export error');
    }
  };

  const handleExportCompleteWorkbook = () => {
    if (!docs.length) return;
    try {
      const wb = XLSX.utils.book_new();
      const usedSheetNames = new Set<string>();
      const uniqueSheet = (raw: string) => {
        const clean = raw.replace(/[:\\/?*[\]]/g, '_').slice(0, 31) || 'Sheet';
        let candidate = clean;
        let idx = 2;
        while (usedSheetNames.has(candidate.toLowerCase())) {
          const suffix = `_${idx++}`;
          candidate = `${clean.slice(0, 31 - suffix.length)}${suffix}`;
        }
        usedSheetNames.add(candidate.toLowerCase());
        return candidate;
      };

      if (filteredRows.length > 0) {
        const summaryData = filteredRows.map((r, idx) => {
          const rec: Record<string, string | number> = {
            Rank: rankByScore ? idx + 1 : '',
            Document: sanitizeSpreadsheetValue(r.filename),
            Status: r.reviewStatus,
            'Flags / Remarks': docFlagsMap[r.documentId]?.summary || 'Clean',
          };
          fields.forEach((f) => {
            const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
            const v = sanitizeSpreadsheetValue(r.cells[k]?.value ?? '');
            rec[f.name] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
          });
          return rec;
        });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryData), uniqueSheet('Summary'));
      }
      if (repeatingTable.rows.length > 0) {
        XLSX.utils.book_append_sheet(wb, buildTableRowsWorksheet(), uniqueSheet('Table Rows'));
      }
      docs.slice(0, 10).forEach((d, idx) => {
        const ws = buildAsIsWorksheet(d);
        XLSX.utils.book_append_sheet(wb, ws, uniqueSheet(`AsIs_${idx + 1}_${d.filename.replace(/[^a-zA-Z0-9]/g, '')}`));
      });
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      triggerBlobDownload(blob, `extractme_complete_workbook_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('success', 'Downloaded Multi-Sheet Complete Workbook (.xlsx)');
    } catch (err) {
      notify('error', 'Failed to generate Complete Workbook', err instanceof Error ? err.message : 'Unknown export error');
    }
  };

  const handleFindReplace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!findText) return;
    let count = 0;
    rows.forEach((r) => {
      Object.entries(r.cells).forEach(([k, cell]) => {
        if (cell.value && cell.value.includes(findText)) {
          updateCell(r.rowId, k, cell.value.split(findText).join(replaceText));
          count += 1;
        }
      });
    });
    setAsIsGrids((prev) => {
      const next: Record<string, string[][]> = { ...prev };
      docs.forEach((d) => {
        const g = prev[d.id] || buildExactLayoutGrid(d);
        next[d.id] = g.map((row) =>
          row.map((c) => {
            if (c.includes(findText)) {
              count += 1;
              return c.split(findText).join(replaceText);
            }
            return c;
          })
        );
      });
      return next;
    });
    setFindReplaceOpen(false);
    notify('success', `Replaced "${findText}" in ${count} cell(s)`);
  };

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customFieldName.trim()) return;
    addCustomDiscoveredField(customFieldName.trim(), customFieldType);
    setCustomFieldName('');
  };

  const handleMergeSelected = () => {
    if (selectedForMerge.length < 2) {
      notify('warning', 'Select at least 2 fields to merge');
      return;
    }
    const first = discoveredFields.find((f) => f.id === selectedForMerge[0]);
    setMergeNameDraft(first?.displayName || 'Merged Field');
    setMergeSheetOpen(true);
  };

  const confirmMergeFields = () => {
    if (!mergeNameDraft.trim() || selectedForMerge.length < 2) return;
    mergeDiscoveredFields(selectedForMerge, mergeNameDraft.trim());
    setSelectedForMerge([]);
    setMergeSheetOpen(false);
  };

  const toggleMergeCheck = (id: string) => {
    setSelectedForMerge((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // Export generation
  const handleGenerateExport = () => {
    let base = rows;
    if (exportScope === 'selected' && selectedRowIds.length > 0) {
      const idSet = new Set(selectedRowIds);
      base = base.filter((r) => idSet.has(r.rowId));
    }
    if (exportOnlyVerified) {
      base = base.filter((r) => r.reviewStatus === 'approved');
    }
    if (!base.length) {
      notify('warning', 'No extracted rows match your export filter');
      return;
    }
    const cleanName = (exportFilename.trim() || 'extractme_export').replace(/[^a-zA-Z0-9_-]+/g, '_');

    if (exportScope === 'report') {
      const report = {
        generated_at: new Date().toISOString(),
        generator: 'ExtractMe by Azrotix Media',
        total_records: base.length,
        records: base.map((r) => ({
          filename: r.filename,
          review_status: r.reviewStatus,
          processing_ms: r.processingMs,
          fields: r.cells,
        })),
      };
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      triggerBlobDownload(blob, `${cleanName}_verification_report.json`);
      setLastExport({ name: `${cleanName}_verification_report.json`, count: base.length });
      notify('success', 'Verification report downloaded');
      return;
    }

    const activeExportFields = fields.filter((f) => {
      const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      return exportSelectedCols.length === 0 || exportSelectedCols.includes(k);
    });

    const resolveHeading = (f: SchemaFieldDef) => {
      if (exportHeadingLang === 'original') return f.name;
      const concept = findCrossLangConcept(f.name);
      if (!concept) return f.name;
      if (exportHeadingLang === 'en') return concept.canonicalEn;
      if (exportHeadingLang === 'hi') return concept.canonicalHi;
      return `${concept.canonicalEn} / ${concept.canonicalHi}`;
    };

    const records = base.map((r) => {
      const rec: Record<string, string | number> = {
        Document: sanitizeSpreadsheetValue(r.filename),
        Status: r.reviewStatus,
      };
      activeExportFields.forEach((f) => {
        const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        const heading = resolveHeading(f);
        const cell = r.cells[key];
        rec[heading] = sanitizeSpreadsheetValue(cell?.value ?? '');
        if (exportIncludeConf) {
          rec[`${heading} (Conf)`] = cell?.confidence != null ? `${Math.round(cell.confidence * 100)}%` : '';
        }
        if (exportIncludeSource) {
          rec[`${heading} (Page)`] = cell?.pageNumber ?? '';
        }
      });
      return rec;
    });

    if (exportFormat === 'json') {
      const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
      triggerBlobDownload(blob, `${cleanName}.json`);
      setLastExport({ name: `${cleanName}.json`, count: records.length });
      notify('success', `Exported ${records.length} records to JSON`);
      return;
    }

    const ws = XLSX.utils.json_to_sheet(records);
    if (exportFormat === 'csv') {
      const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      triggerBlobDownload(blob, `${cleanName}.csv`);
      setLastExport({ name: `${cleanName}.csv`, count: records.length });
      notify('success', `Exported ${records.length} records to CSV`);
      return;
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, exportSheetName.slice(0, 31) || 'Extracted Data');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    triggerBlobDownload(blob, `${cleanName}.xlsx`);
    setLastExport({ name: `${cleanName}.xlsx`, count: records.length });
    notify('success', `Exported ${records.length} records to XLSX`);
  };

  const tabLabel = (id: ExtractMeTab): string => {
    if (id === 'documents') return t.navDocuments;
    if (id === 'results') return t.navSpreadsheet;
    if (id === 'downloads') return t.navExports;
    return DOCK_ITEMS.find((d) => d.id === id)?.label || id;
  };

  const pageTitle = tabLabel(tab);

  const pillItems = PRIMARY_PILL_TABS.map((id) => {
    const count =
      id === 'documents'
        ? docs.length
        : id === 'discover'
          ? discoveredFields.length
          : id === 'results'
            ? rows.length
            : undefined;
    return { id, label: tabLabel(id), count };
  });

  const activePill: ExtractMeTab | null = PRIMARY_PILL_TABS.includes(tab) ? tab : null;

  return (
    <div className="cb relative min-h-screen overflow-x-clip" data-theme={theme} data-palette={palette}>
      {/* Ambient Mesh Background */}
      <div className="cb-mesh" aria-hidden="true" />

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.png,.jpg,.jpeg,.webp,.tiff,.tif,.docx,.txt,.zip"
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        // @ts-expect-error webkitdirectory is standard in modern browsers
        webkitdirectory=""
        directory=""
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Desktop Floating Dark Navigation Dock */}
      <aside
        aria-label="Workspace navigation"
        className="fixed left-4 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-center gap-1.5 rounded-full bg-[#111214] p-2 text-white shadow-[0_22px_50px_-12px_rgba(0,0,0,0.45)] ring-1 ring-white/10 lg:flex"
      >
        <button
          type="button"
          onClick={() => setTab('overview')}
          aria-label="ExtractMe Home"
          className="mb-1 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white transition-transform hover:scale-105"
        >
          <ExtractMeMark size={20} />
        </button>

        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`cb-dock-btn relative grid h-10 w-10 place-items-center rounded-full transition-colors ${
                active ? 'bg-white text-[#111214]' : 'text-white/65 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon size={18} />
              <span className="cb-tipr pointer-events-none absolute left-[52px] whitespace-nowrap rounded-lg bg-[#111214] px-2.5 py-1 text-xs font-semibold text-white opacity-0 shadow-lg ring-1 ring-white/15 transition-opacity">
                {item.label}
              </span>
            </button>
          );
        })}

        <div className="my-1 h-px w-6 bg-white/15" />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="cb-dock-btn relative grid h-10 w-10 place-items-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white"
        >
          {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          <span className="cb-tipr pointer-events-none absolute left-[52px] whitespace-nowrap rounded-lg bg-[#111214] px-2.5 py-1 text-xs font-semibold text-white opacity-0 shadow-lg ring-1 ring-white/15 transition-opacity">
            {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
          </span>
        </button>
      </aside>

      {/* Main Content Container */}
      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1440px] flex-col px-4 pb-24 pt-5 sm:px-6 lg:pb-10 lg:pl-[88px] lg:pr-8">
        {/* Top Bar */}
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1px_var(--cb-rim)]">
              <ExtractMeMark size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-bold tracking-tight">ExtractMe</span>
                <span className="cb-faint text-[11px] font-medium">by Azrotix Media</span>
              </div>
              <RiseTitle key={pageTitle} text={pageTitle} />
            </div>
          </div>

          <div className="hidden xl:block">
            <PillTabs items={pillItems} value={activePill} onSelect={(v) => setTab(v)} label="Primary sections" />
          </div>

          <div className="flex items-center gap-2">
            {/* Language Switcher */}
            <div className="hidden sm:block">
              <Segmented
                small
                label="Interface language"
                items={[
                  { id: 'auto' as const, label: 'Auto' },
                  { id: 'en' as const, label: 'EN' },
                  { id: 'hi' as const, label: 'हिंदी' },
                ]}
                value={uiLang}
                onChange={setUiLang}
              />
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
              className="cb-btn h-9 w-9 justify-center rounded-full p-0 lg:hidden"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>

            {docs.length > 0 && (
              <button
                type="button"
                onClick={() => setClearConfirmOpen(true)}
                className="cb-btn h-9 rounded-full px-3.5 text-xs font-semibold text-rose-600 dark:text-rose-400"
              >
                <Trash2 size={14} />
                <span className="hidden sm:inline">{t.clearData}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              title="Quick Command Menu (Ctrl+K)"
              className="cb-btn hidden h-9 rounded-full px-3 text-[11px] font-semibold sm:inline-flex"
            >
              ⌘K
            </button>
          </div>
        </header>

        {/* Guided 4-Step Workflow Stepper */}
        <nav
          aria-label="Extraction workflow steps"
          className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--cb-glass)] px-3.5 py-2 shadow-[inset_0_0_0_1px_var(--cb-rim)]"
        >
          {[
            { id: 'overview' as const, num: '1', label: `Upload (${docs.length})`, done: docs.length > 0 },
            { id: 'discover' as const, num: '2', label: `Select Fields (${selectedFieldCount})`, done: selectedFieldCount > 0 },
            { id: 'results' as const, num: '3', label: `Extract & Verify (${rows.length})`, done: rows.length > 0 && reviewNeededCount === 0 },
            { id: 'downloads' as const, num: '4', label: 'Export', done: !!lastExport },
          ].map((step, idx) => {
            const active = tab === step.id || (step.id === 'results' && tab === 'extraction');
            return (
              <React.Fragment key={step.id}>
                <button
                  type="button"
                  onClick={() => setTab(step.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]'
                      : step.done
                        ? 'bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]'
                        : 'cb-muted hover:bg-[var(--cb-well)]'
                  }`}
                >
                  {step.done && !active ? <Check size={12} /> : <span>{step.num}.</span>}
                  <span>{step.label}</span>
                </button>
                {idx < 3 && <span className="cb-faint text-xs">→</span>}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Global Active Processing Banner */}
        <AnimatePresence>
          {processing.active && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25, ease: EXPO }}
              className="cb-pane mb-5 flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
            >
              <div className="flex items-center gap-3">
                <Loader2 size={18} className="animate-spin text-[var(--cb-primary)]" />
                <div>
                  <div className="text-[13px] font-semibold">
                    {processing.stage} {processing.currentDocument ? `— ${processing.currentDocument}` : ''}
                  </div>
                  <div className="cb-muted text-xs">
                    {processing.completed} / {processing.total} processed
                    {processing.failed > 0 ? ` · ${processing.failed} failed` : ''} · {(processing.elapsedMs / 1000).toFixed(1)}s
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="h-2 w-36 overflow-hidden rounded-full bg-[var(--cb-well)]">
                  <div
                    className="h-full rounded-full bg-[var(--cb-primary)] transition-all duration-300"
                    style={{
                      width: `${processing.total > 0 ? Math.min(100, Math.round((processing.completed / processing.total) * 100)) : 15}%`,
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={cancelProcessing}
                  className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Workspace View */}
        <main className="flex-1">
          {tab === 'overview' && (
            <div className="grid gap-5">
              {/* 4 KPI Tiles */}
              <Land i={0} label="Session metrics" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                <div className="cb-tile cb-sky flex flex-col justify-between p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold opacity-75">Uploaded Documents</span>
                    <FileText size={16} className="opacity-70" />
                  </div>
                  <div className="mt-3 text-[28px] font-bold tabular-nums tracking-tight">
                    <Count value={docs.length} />
                  </div>
                  <div className="mt-1 text-[11px] opacity-70">Local RAM only · Zero server upload</div>
                </div>

                <div className="cb-tile cb-mint flex flex-col justify-between p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold opacity-75">Discovered Fields</span>
                    <Sparkles size={16} className="opacity-70" />
                  </div>
                  <div className="mt-3 text-[28px] font-bold tabular-nums tracking-tight">
                    <Count value={discoveredFields.length} />
                  </div>
                  <div className="mt-1 text-[11px] opacity-70">{selectedFieldCount} selected for export</div>
                </div>

                <div className="cb-tile cb-lemon flex flex-col justify-between p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold opacity-75">Extracted Records</span>
                    <Table2 size={16} className="opacity-70" />
                  </div>
                  <div className="mt-3 text-[28px] font-bold tabular-nums tracking-tight">
                    <Count value={rows.length} />
                  </div>
                  <div className="mt-1 text-[11px] opacity-70">Editable spreadsheet rows</div>
                </div>

                <div className="cb-tile cb-coral flex flex-col justify-between p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold opacity-75">Needs Verification</span>
                    <AlertTriangle size={16} className="opacity-70" />
                  </div>
                  <div className="mt-3 text-[28px] font-bold tabular-nums tracking-tight">
                    <Count value={reviewNeededCount} />
                  </div>
                  <div className="mt-1 text-[11px] opacity-70">Click cells in Results to inspect</div>
                </div>
              </Land>

              {/* Upload & Quick Start Grid */}
              <div className="grid gap-5 lg:grid-cols-12">
                <Land i={1} className="cb-pane p-6 lg:col-span-7">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold tracking-tight">Document Upload</h2>
                      <p className="cb-muted text-xs">Any document. Meaningful data. PDF, JPG, PNG, TIFF, WEBP, DOCX, TXT, or ZIP.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 text-[11px] font-semibold">
                        <Switch on={autoExtractOnUpload} onChange={setAutoExtractOnUpload} label="Auto-extract after upload" />
                        Auto-Extract
                      </label>
                      <span className="cb-well rounded-full px-2.5 py-1 text-[11px] font-semibold">
                        {t.localRamOnly}
                      </span>
                    </div>
                  </div>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDrop}
                    className={`flex flex-col items-center justify-center rounded-[18px] border-2 border-dashed p-7 text-center transition-all ${
                      dragActive
                        ? 'border-[var(--cb-primary)] bg-[var(--cb-primary-soft)]'
                        : 'border-[var(--cb-line-2)] bg-[var(--cb-glass-2)]'
                    }`}
                  >
                    <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
                      <Upload size={20} />
                    </div>
                    <p className="text-sm font-semibold">{t.dropHere}</p>
                    <p className="cb-muted mt-1 text-xs">
                      {t.dropSub}
                    </p>

                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)] transition-transform active:scale-95"
                      >
                        <Plus size={14} /> {t.selectFiles}
                      </button>
                      <button
                        type="button"
                        onClick={() => folderInputRef.current?.click()}
                        className="cb-btn h-9 rounded-full px-3.5 text-xs font-semibold"
                      >
                        <FolderOpen size={14} /> {t.selectFolder}
                      </button>
                      <button
                        type="button"
                        onClick={() => zipInputRef.current?.click()}
                        className="cb-btn h-9 rounded-full px-3.5 text-xs font-semibold"
                      >
                        Upload ZIP
                      </button>
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="cb-btn h-9 rounded-full px-3.5 text-xs font-semibold"
                      >
                        <Camera size={14} /> Camera
                      </button>
                      <button
                        type="button"
                        onClick={loadSyntheticMixedSamples}
                        className="cb-btn h-9 rounded-full px-3.5 text-xs font-semibold"
                      >
                        Load Sample Batch
                      </button>
                    </div>
                  </div>

                  {/* Quick Workflow Steps */}
                  {docs.length > 0 && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                      <div className="text-xs font-medium">
                        <span className="font-bold">{docs.length}</span> documents ready ·{' '}
                        <span className="font-bold">{discoveredFields.length}</span> fields discovered
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setTab('discover')}
                          className="cb-btn h-8 rounded-full px-3.5 text-xs font-semibold"
                        >
                          Select Fields ({selectedFieldCount})
                        </button>
                        <button
                          type="button"
                          onClick={handleStartExtraction}
                          disabled={selectedFieldCount === 0 || processing.active}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)] disabled:opacity-40"
                        >
                          <ScanLine size={13} /> Extract Data
                        </button>
                      </div>
                    </div>
                  )}
                </Land>

                {/* Recent Uploaded Documents */}
                <Land i={2} className="cb-pane flex flex-col p-6 lg:col-span-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-base font-bold tracking-tight">Session Queue</h2>
                    {docs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTab('documents')}
                        className="cb-muted text-xs font-semibold hover:text-[var(--cb-text)]"
                      >
                        View all →
                      </button>
                    )}
                  </div>

                  {docs.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center rounded-2xl bg-[var(--cb-glass-2)] p-6 text-center">
                      <ShieldCheck size={28} className="cb-muted mb-2 opacity-60" />
                      <p className="text-xs font-semibold">No documents in this session yet</p>
                      <p className="cb-muted mt-1 text-[11px]">
                        Upload documents or click Load Sample Batch to test automatic field discovery.
                      </p>
                    </div>
                  ) : (
                    <div className="cb-scroll flex max-h-[290px] flex-col gap-2 overflow-y-auto pr-1">
                      <AnimatePresence initial={false}>
                        {docs.slice(0, 8).map((doc) => (
                          <motion.div
                            key={doc.id}
                            layout
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            className="cb-row flex items-center justify-between gap-2 rounded-xl bg-[var(--cb-glass-2)] px-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold">{doc.filename}</div>
                              <div className="cb-muted flex items-center gap-2 text-[11px]">
                                <span>{formatBytes(doc.sizeBytes)}</span>
                                <span>·</span>
                                <span>{doc.pages.length}p</span>
                                {doc.category && (
                                  <>
                                    <span>·</span>
                                    <span className="capitalize">{doc.category}</span>
                                  </>
                                )}
                                {doc.isDuplicate && <span className="text-amber-600">Duplicate</span>}
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                aria-label={`Preview ${doc.filename}`}
                                className="cb-muted grid h-7 w-7 place-items-center rounded-full hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeDocument(doc.id)}
                                aria-label={`Remove ${doc.filename}`}
                                className="cb-muted grid h-7 w-7 place-items-center rounded-full hover:bg-rose-500/15 hover:text-rose-500"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  )}
                </Land>
              </div>
            </div>
          )}

          {tab === 'documents' && (
            <Land i={0} className="cb-pane p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">Uploaded Documents ({docs.length})</h2>
                  <p className="cb-muted text-xs">Inspect parsed text, OCR confidence, image restoration quality, and page previews.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search size={14} className="cb-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={docSearch}
                      onChange={(e) => setDocSearch(e.target.value)}
                      placeholder="Search documents..."
                      className="cb-input h-9 rounded-full pl-8 pr-3 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]"
                  >
                    <Plus size={14} /> Add Files
                  </button>
                </div>
              </div>

              {filteredDocs.length === 0 ? (
                <div className="rounded-2xl bg-[var(--cb-glass-2)] p-10 text-center">
                  <p className="text-sm font-semibold">No documents match your view</p>
                  <p className="cb-muted mt-1 text-xs">Upload files or folders from Overview to begin.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="cb-muted border-b border-[var(--cb-line)] text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 pr-3 font-semibold">Document</th>
                        <th className="py-2.5 px-3 font-semibold">Category</th>
                        <th className="py-2.5 px-3 font-semibold">Pages</th>
                        <th className="py-2.5 px-3 font-semibold">Engine</th>
                        <th className="py-2.5 px-3 font-semibold">Quality</th>
                        <th className="py-2.5 px-3 font-semibold">Size</th>
                        <th className="py-2.5 pl-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cb-line)]">
                      {filteredDocs.map((doc) => (
                        <tr key={doc.id} className="cb-row">
                          <td className="py-3 pr-3 font-semibold">
                            <div>{doc.filename}</div>
                            {doc.relativePath && doc.relativePath !== doc.filename && (
                              <div className="cb-muted text-[11px] font-normal">{doc.relativePath}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 capitalize">{doc.category || 'general'}</td>
                          <td className="py-3 px-3">{doc.pages.length}</td>
                          <td className="py-3 px-3">{doc.pages[0]?.engine === 'tesseract_js' ? 'Tesseract OCR' : 'Direct Text'}</td>
                          <td className="py-3 px-3">
                            {(() => {
                              const q = doc.pages[0]?.quality;
                              if (!q) return <span className="cb-well rounded-full px-2 py-0.5 text-[10px] font-semibold">Digital</span>;
                              const label =
                                q.blurSeverity === 'blurry'
                                  ? 'Blurry · Restored'
                                  : q.blurSeverity === 'mild_blur'
                                    ? 'Mild Blur'
                                    : q.hasShadowOrUnevenLighting
                                      ? 'Shadow · Balanced'
                                      : 'Sharp';
                              return <span className="cb-well rounded-full px-2 py-0.5 text-[10px] font-semibold">{label}</span>;
                            })()}
                          </td>
                          <td className="py-3 px-3 tabular-nums">{formatBytes(doc.sizeBytes)}</td>
                          <td className="py-3 pl-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                className="cb-btn h-7 rounded-full px-2.5 text-[11px] font-semibold"
                              >
                                <Eye size={12} /> Inspect
                              </button>
                              <button
                                type="button"
                                onClick={() => removeDocument(doc.id)}
                                className="cb-btn h-7 rounded-full px-2.5 text-[11px] font-semibold text-rose-600"
                              >
                                Remove
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Land>
          )}

          {tab === 'discover' && (
            <Land i={0} className="cb-pane p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">Dynamic Field Discovery ({discoveredFields.length})</h2>
                  <p className="cb-muted text-xs">
                    Select, rename, merge, or add custom Hindi/English fields before running structured extraction.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => runDiscovery(true)}
                    disabled={docs.length === 0 || processing.active}
                    className="cb-btn h-9 rounded-full px-3.5 text-xs font-semibold disabled:opacity-40"
                  >
                    <RefreshCw size={13} /> Exhaustive Scan
                  </button>
                  <button
                    type="button"
                    onClick={handleStartExtraction}
                    disabled={selectedFieldCount === 0 || processing.active}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)] disabled:opacity-40"
                  >
                    <ScanLine size={14} /> Start Extraction ({selectedFieldCount})
                  </button>
                </div>
              </div>

              {/* Controls Bar */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--cb-glass-2)] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search size={13} className="cb-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fieldSearch}
                      onChange={(e) => setFieldSearch(e.target.value)}
                      placeholder="Filter discovered fields..."
                      className="cb-input h-8 rounded-full pl-8 pr-3 text-xs"
                    />
                  </div>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter by document category"
                    className="cb-input h-8 rounded-full px-3 text-xs capitalize"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c === 'all' ? 'All Categories' : c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => selectAllDiscovered(true)}
                    className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => selectAllDiscovered(false)}
                    className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                  >
                    Deselect All
                  </button>
                  {selectedForMerge.length >= 2 && (
                    <button
                      type="button"
                      onClick={handleMergeSelected}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--cb-primary)] px-3 text-xs font-semibold text-white"
                    >
                      <GitMerge size={12} /> Merge ({selectedForMerge.length})
                    </button>
                  )}
                </div>
              </div>

              {/* Natural-Language Extraction Prompt */}
              <form onSubmit={handleApplyNlPrompt} className="mb-3 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={nlPrompt}
                  onChange={(e) => setNlPrompt(e.target.value)}
                  placeholder='Natural-language prompt (e.g. "Extract name, registration no, father name, cgpa, marks obt, percentage")...'
                  className="cb-input h-9 min-w-[260px] flex-1 rounded-full px-4 text-xs"
                />
                <button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]">
                  <Sparkles size={13} /> Apply Prompt
                </button>
              </form>

              {/* Add Custom Field */}
              <form onSubmit={handleAddCustomField} className="mb-4 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customFieldName}
                  onChange={(e) => setCustomFieldName(e.target.value)}
                  placeholder="Add custom field (e.g. Registration Number or पंजीकरण संख्या)..."
                  className="cb-input h-9 min-w-[240px] flex-1 rounded-full px-4 text-xs"
                />
                <select
                  value={customFieldType}
                  onChange={(e) => setCustomFieldType(e.target.value as SchemaFieldDef['data_type'])}
                  aria-label="Custom field data type"
                  className="cb-input h-9 rounded-full px-3 text-xs"
                >
                  <option value="text">Text</option>
                  <option value="identifier">Identifier</option>
                  <option value="integer">Integer</option>
                  <option value="decimal">Decimal</option>
                  <option value="currency">Currency</option>
                  <option value="date">Date</option>
                  <option value="email">Email</option>
                  <option value="phone">Phone</option>
                  <option value="percentage">Percentage</option>
                </select>
                <button type="submit" className="cb-btn h-9 rounded-full px-4 text-xs font-semibold">
                  <Plus size={14} /> Add Field
                </button>
              </form>

              {/* Fields Table */}
              {filteredFields.length === 0 ? (
                <div className="rounded-2xl bg-[var(--cb-glass-2)] p-10 text-center">
                  <p className="text-sm font-semibold">No fields discovered yet</p>
                  <p className="cb-muted mt-1 text-xs">
                    Upload documents, load a sample batch, or add a custom field above to begin.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]"
                    >
                      <Plus size={13} /> Select Files
                    </button>
                    <button
                      type="button"
                      onClick={loadSyntheticMixedSamples}
                      className="cb-btn h-8 rounded-full px-3.5 text-xs font-semibold"
                    >
                      Load Sample Batch
                    </button>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="cb-muted border-b border-[var(--cb-line)] text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 pr-2 font-semibold">Use</th>
                        <th className="py-2.5 px-2 font-semibold">Merge</th>
                        <th className="py-2.5 px-3 font-semibold">Field Name</th>
                        <th className="py-2.5 px-3 font-semibold">Original Labels</th>
                        <th className="py-2.5 px-3 font-semibold">Coverage</th>
                        <th className="py-2.5 px-3 font-semibold">Sample Values</th>
                        <th className="py-2.5 px-3 font-semibold">Type</th>
                        <th className="py-2.5 pl-3 text-right font-semibold">Order / Edit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cb-line)]">
                      {filteredFields.map((f: DiscoveredField) => (
                        <tr key={f.id} className="cb-row">
                          <td className="py-2.5 pr-2">
                            <input
                              type="checkbox"
                              checked={f.selected}
                              onChange={() => toggleDiscoveredField(f.id)}
                              aria-label={`Select ${f.displayName}`}
                              className="h-4 w-4 rounded accent-[var(--cb-primary)]"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="checkbox"
                              checked={selectedForMerge.includes(f.id)}
                              onChange={() => toggleMergeCheck(f.id)}
                              aria-label={`Mark ${f.displayName} for merge`}
                              className="h-3.5 w-3.5 rounded"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-semibold">
                            {renamingId === f.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  className="cb-input h-7 w-36 rounded-lg px-2 text-xs"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (renameDraft.trim()) renameDiscoveredField(f.id, renameDraft.trim());
                                    setRenamingId(null);
                                  }}
                                  className="cb-btn h-7 rounded-lg px-2 text-[11px]"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingId(f.id);
                                  setRenameDraft(f.displayName);
                                }}
                                title="Click to rename"
                                className="text-left hover:underline"
                              >
                                {f.displayName}
                              </button>
                            )}
                          </td>
                          <td className="cb-muted py-2.5 px-3 max-w-[160px] truncate">
                            {f.originalLabels.join(', ') || '—'}
                          </td>
                          <td className="py-2.5 px-3 tabular-nums">
                            {f.coveragePct}% ({f.documentCount}/{f.totalAnalyzed})
                          </td>
                          <td className="cb-muted py-2.5 px-3 max-w-[200px] truncate">
                            {f.sampleValues.slice(0, 2).join(' | ') || '—'}
                          </td>
                          <td className="py-2.5 px-3 uppercase text-[10px] font-bold">{f.dataType}</td>
                          <td className="py-2.5 pl-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => reorderDiscoveredField(f.id, 'up')}
                                aria-label="Move up"
                                className="cb-muted grid h-6 w-6 place-items-center rounded hover:bg-[var(--cb-well)]"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => reorderDiscoveredField(f.id, 'down')}
                                aria-label="Move down"
                                className="cb-muted grid h-6 w-6 place-items-center rounded hover:bg-[var(--cb-well)]"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeDiscoveredField(f.id)}
                                aria-label="Remove field"
                                className="cb-muted grid h-6 w-6 place-items-center rounded hover:bg-rose-500/15 hover:text-rose-500"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {uncertainFields.length > 0 && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => setShowUncertain((v) => !v)}
                    className="cb-muted text-xs font-semibold hover:underline"
                  >
                    {showUncertain ? 'Hide' : 'Show'} uncertain field candidates ({uncertainFields.length})
                  </button>
                  {showUncertain && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {uncertainFields.map((uf) => (
                        <button
                          key={uf.id}
                          type="button"
                          onClick={() => addCustomDiscoveredField(uf.displayName, uf.dataType)}
                          className="cb-btn h-7 rounded-full px-3 text-[11px]"
                        >
                          + {uf.displayName} ({uf.coveragePct}%)
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {rejectedCandidates.length > 0 && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => setShowRejected((v) => !v)}
                    className="cb-faint text-xs font-semibold hover:underline"
                  >
                    {showRejected ? 'Hide' : 'Show'} Discovery Diagnostics — rejected noise ({rejectedCandidates.length})
                  </button>
                  {showRejected && (
                    <div className="cb-scroll mt-2 max-h-44 overflow-auto rounded-2xl bg-[var(--cb-glass-2)] p-3 text-[11px]">
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {rejectedCandidates.slice(0, 30).map((rc, i) => (
                          <div key={`${rc.label}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--cb-glass)] px-2.5 py-1">
                            <span className="truncate font-mono">{rc.label}</span>
                            <span className="cb-muted shrink-0">{rc.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Land>
          )}

          {tab === 'extraction' && (
            <div className="grid gap-5 lg:grid-cols-12">
              <Land i={0} className="cb-pane p-6 lg:col-span-7">
                <h2 className="text-base font-bold">Extraction Engine Configuration</h2>
                <p className="cb-muted mb-5 text-xs">
                  Choose OCR restoration strategy, language packs, and optional local AI mode.
                </p>

                <div className="grid gap-4">
                  <div>
                    <div className="mb-1.5 text-xs font-semibold">Processing Mode</div>
                    <Segmented<ProcessingMode>
                      label="Processing mode"
                      items={[
                        { id: 'basic', label: 'Basic (OCR + Rules)' },
                        { id: 'browser_ai', label: 'Browser AI' },
                        { id: 'local_ollama', label: 'Local Ollama' },
                      ]}
                      value={mode}
                      onChange={setMode}
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-semibold">Document Quality & OCR Strategy</div>
                    <Segmented<OcrStrategy>
                      label="OCR strategy"
                      items={[
                        { id: 'fast', label: 'Fast' },
                        { id: 'smart', label: 'Smart' },
                        { id: 'deep', label: 'Deep Scan' },
                        { id: 'handwriting', label: 'Handwriting' },
                      ]}
                      value={ocrStrategy}
                      onChange={setOcrStrategy}
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-semibold">Document Language (OCR)</div>
                    <Segmented<'eng' | 'hin' | 'eng+hin'>
                      label="OCR language"
                      items={[
                        { id: 'eng', label: 'English' },
                        { id: 'hin', label: 'हिंदी (Hindi)' },
                        { id: 'eng+hin', label: 'Eng + हिंदी' },
                      ]}
                      value={ocrLang as 'eng' | 'hin' | 'eng+hin'}
                      onChange={(v) => setOcrLang(v)}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                    <div>
                      <div className="text-xs font-bold">Local Session Recovery</div>
                      <div className="cb-muted text-[11px]">Save workspace in browser IndexedDB across refreshes</div>
                    </div>
                    <Switch on={persistSession} onChange={setPersistSession} label="Persist local session" />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                    <div>
                      <div className="text-xs font-bold">Local Self-Training ({learnedRulesCount} rules)</div>
                      <div className="cb-muted text-[11px]">Learn verified field labels locally in browser storage (never uploaded)</div>
                    </div>
                    <Switch on={selfTrainEnabled} onChange={setSelfTrainEnabled} label="Enable local self-training" />
                  </div>

                  {learnedRulesCount > 0 && (
                    <button
                      type="button"
                      onClick={resetLearnedMemory}
                      className="cb-btn h-8 w-full justify-center rounded-full text-xs font-semibold"
                    >
                      Reset Learned Memory ({learnedRulesCount})
                    </button>
                  )}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleStartExtraction}
                      disabled={docs.length === 0 || selectedFieldCount === 0 || processing.active}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--cb-pill)] px-5 text-xs font-semibold text-[var(--cb-on-pill)] disabled:opacity-40"
                    >
                      <ScanLine size={15} /> Run Extraction on {docs.length} Documents ({selectedFieldCount} fields)
                    </button>
                  </div>
                </div>
              </Land>

              <Land i={1} className="cb-pane p-6 lg:col-span-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold">Reusable Templates</h2>
                    <p className="cb-muted text-xs">Apply a preset or save your current schema.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTplNameDraft('');
                      setTplDescDraft('');
                      setSaveTplOpen(true);
                    }}
                    disabled={fields.length === 0}
                    className="cb-btn h-8 rounded-full px-3 text-xs font-semibold disabled:opacity-40"
                  >
                    <Plus size={13} /> Save Schema
                  </button>
                </div>
                <div className="grid gap-2.5">
                  {templates.map((tpl) => (
                    <div key={tpl.id} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                      <div className="min-w-0">
                        <div className="text-xs font-bold">{tpl.name}</div>
                        <div className="cb-muted truncate text-[11px]">{tpl.description}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            applyTemplate(tpl);
                            setTab('discover');
                          }}
                          className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                        >
                          Apply
                        </button>
                        {!tpl.isBuiltin && (
                          <button
                            type="button"
                            onClick={() => deleteCustomTemplate(tpl.id)}
                            aria-label={`Delete ${tpl.name}`}
                            className="cb-muted grid h-8 w-8 place-items-center rounded-full hover:bg-rose-500/15 hover:text-rose-500"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Land>
            </div>
          )}

          {tab === 'results' && (
            <Land i={0} className="cb-pane p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">Extraction Results ({filteredRows.length})</h2>
                  <p className="cb-muted text-xs">Click any cell to edit inline or open the Document Verification Sheet.</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search size={13} className="cb-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={resultSearch}
                      onChange={(e) => setResultSearch(e.target.value)}
                      placeholder="Search records..."
                      className="cb-input h-8 rounded-full pl-8 pr-3 text-xs"
                    />
                  </div>
                  <Segmented
                    small
                    label="Filter results"
                    items={[
                      { id: 'all' as const, label: 'All' },
                      { id: 'review' as const, label: 'Needs Review' },
                      { id: 'approved' as const, label: 'Verified' },
                    ]}
                    value={resultFilter}
                    onChange={setResultFilter}
                  />
                  <Segmented
                    small
                    label="Result layout"
                    items={[
                      { id: 'table' as const, label: 'Table' },
                      { id: 'cards' as const, label: 'Cards' },
                      { id: 'asis' as const, label: 'As-Is Sheet' },
                    ]}
                    value={resultView}
                    onChange={setResultView}
                  />
                  {filteredRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedRowIds(
                          selectedRowIds.length === filteredRows.length ? [] : filteredRows.map((r) => r.rowId)
                        )
                      }
                      className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                    >
                      {selectedRowIds.length === filteredRows.length ? 'Deselect All' : 'Select All'}
                    </button>
                  )}
                  {selectedRowIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        selectedRowIds.forEach((id) => verifyRow(id, 'approved'));
                        notify('success', `Verified ${selectedRowIds.length} selected record(s)`);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-transform hover:bg-emerald-700 active:scale-95"
                    >
                      <CheckCircle2 size={13} /> Verify Selected ({selectedRowIds.length})
                    </button>
                  )}
                  {repeatingTable.rows.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportRepeatingTable}
                      className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                    >
                      <Table2 size={13} /> Export Table Rows ({repeatingTable.rows.length})
                    </button>
                  )}
                  {rows.length > 0 && (
                    <button
                      type="button"
                      onClick={trainFromCurrentResults}
                      title="Learn field labels & layouts locally in your browser from these results"
                      className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                    >
                      <Sparkles size={13} /> Train Engine ({learnedRulesCount})
                    </button>
                  )}
                  {rows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRankByScore((v) => !v)}
                      className={`h-8 rounded-full px-3 text-xs font-semibold transition-colors ${
                        rankByScore ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]' : 'cb-btn'
                      }`}
                    >
                      {rankByScore ? 'Ranked ↓' : 'Rank / Sort'}
                    </button>
                  )}
                  {(rows.length > 0 || docs.length > 0) && (
                    <button
                      type="button"
                      onClick={() => setFindReplaceOpen(true)}
                      className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                    >
                      Find & Replace
                    </button>
                  )}
                  {docs.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportCompleteWorkbook}
                      className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                    >
                      <FileSpreadsheet size={13} /> Complete Workbook
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTab('downloads')}
                    disabled={rows.length === 0}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-3.5 text-xs font-semibold text-[var(--cb-on-pill)] disabled:opacity-40"
                  >
                    <Download size={13} /> Export
                  </button>
                </div>
              </div>

              {resultView === 'asis' && activeAsIsDoc ? (
                <div className="grid gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--cb-glass-2)] p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold">As-Is Editable Excel View:</span>
                      {docs.length > 1 ? (
                        <select
                          value={activeAsIsDoc.id}
                          onChange={(e) => setActiveAsIsDocId(e.target.value)}
                          aria-label="Select document for As-Is Excel view"
                          className="cb-input h-8 rounded-full px-3 text-xs"
                        >
                          {docs.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.filename}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="cb-muted text-xs font-semibold">{activeAsIsDoc.filename}</span>
                      )}
                      <span className="cb-faint text-[11px]">Click any cell to edit values directly before downloading</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handlePrintAsIsPdf(activeAsIsDoc)}
                        className="cb-btn h-8 rounded-full px-3 text-xs font-semibold"
                      >
                        <Printer size={13} /> Print / Save PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportAsIsExcel(activeAsIsDoc)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-3.5 text-xs font-semibold text-[var(--cb-on-pill)]"
                      >
                        <Download size={13} /> Download As-Is Excel (.xlsx)
                      </button>
                    </div>
                  </div>

                  <div className="cb-scroll max-h-[540px] overflow-auto rounded-2xl border border-[var(--cb-line)] bg-[var(--cb-glass-2)] p-2">
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {activeAsIsGrid.map((row, rIdx) => (
                          <tr key={rIdx} className="border-b border-[var(--cb-line)] last:border-b-0">
                            <td className="cb-faint select-none px-2 py-1 text-[10px] tabular-nums">{rIdx + 1}</td>
                            {row.map((cellVal, cIdx) => (
                              <td key={cIdx} className="min-w-[85px] border-l border-[var(--cb-line)] p-0.5">
                                <input
                                  type="text"
                                  value={cellVal}
                                  onChange={(e) => updateAsIsCell(activeAsIsDoc.id, rIdx, cIdx, e.target.value)}
                                  className="w-full rounded bg-transparent px-1.5 py-1 text-xs focus:bg-[var(--cb-glass-3)] focus:outline-none focus:ring-1 focus:ring-[var(--cb-primary)]"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="rounded-2xl bg-[var(--cb-glass-2)] p-10 text-center">
                  <FileSpreadsheet size={28} className="cb-muted mx-auto mb-2 opacity-60" />
                  <p className="text-sm font-semibold">No extracted records yet</p>
                  <p className="cb-muted mt-1 text-xs">
                    {docs.length === 0
                      ? 'Upload documents or load the sample batch to see extracted results.'
                      : 'Select fields in Discover Fields and click Start Extraction.'}
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {docs.length === 0 ? (
                      <>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]"
                        >
                          <Plus size={13} /> Select Files
                        </button>
                        <button
                          type="button"
                          onClick={loadSyntheticMixedSamples}
                          className="cb-btn h-8 rounded-full px-3.5 text-xs font-semibold"
                        >
                          Load Sample Batch
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setTab('discover')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]"
                      >
                        Go to Discover Fields →
                      </button>
                    )}
                  </div>
                </div>
              ) : resultView === 'table' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="cb-muted border-b border-[var(--cb-line)] text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 pr-2">
                          <input
                            type="checkbox"
                            aria-label="Select all rows"
                            checked={selectedRowIds.length > 0 && selectedRowIds.length === filteredRows.length}
                            onChange={(e) =>
                              setSelectedRowIds(e.target.checked ? filteredRows.map((r) => r.rowId) : [])
                            }
                          />
                        </th>
                        <th className="py-2.5 px-3 font-semibold">Document</th>
                        {fields.map((f) => (
                          <th key={f.key || f.name} className="py-2.5 px-3 font-semibold">
                            {f.name}
                          </th>
                        ))}
                        <th className="py-2.5 px-3 font-semibold">Flags</th>
                        <th className="py-2.5 pl-3 text-right font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cb-line)]">
                      {filteredRows.map((row) => (
                        <tr key={row.rowId} className="cb-row">
                          <td className="py-2.5 pr-2">
                            <input
                              type="checkbox"
                              aria-label={`Select ${row.filename}`}
                              checked={selectedRowIds.includes(row.rowId)}
                              onChange={(e) =>
                                setSelectedRowIds(
                                  e.target.checked
                                    ? [...selectedRowIds, row.rowId]
                                    : selectedRowIds.filter((id) => id !== row.rowId)
                                )
                              }
                            />
                          </td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap">{row.filename}</td>
                          {fields.map((f) => {
                            const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                            const cell = row.cells[key];
                            const val = cell?.value ?? '';
                            const isDup = !!val && !!duplicateValuesByField[key]?.has(val.trim().toLowerCase());
                            const isBadEmail = f.data_type === 'email' && !!val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
                            const needsReview =
                              cell?.reviewStatus === 'manual_review_required' ||
                              cell?.reviewStatus === 'review_suggested' ||
                              isDup ||
                              isBadEmail;
                            const isInline = inlineEditCell?.rowId === row.rowId && inlineEditCell?.key === key;
                            return (
                              <td key={key} className="py-2 px-3">
                                {isInline ? (
                                  <input
                                    type="text"
                                    value={inlineDraft}
                                    onChange={(e) => setInlineDraft(e.target.value)}
                                    onBlur={() => {
                                      updateCell(row.rowId, key, inlineDraft);
                                      setInlineEditCell(null);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        updateCell(row.rowId, key, inlineDraft);
                                        setInlineEditCell(null);
                                        notify('success', 'Cell updated');
                                      } else if (e.key === 'Escape') {
                                        setInlineEditCell(null);
                                      }
                                    }}
                                    autoFocus
                                    className="cb-input h-7 w-full min-w-[110px] rounded-lg px-2 text-xs"
                                  />
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!cell) return;
                                      setInspectCell({ row, field: f, cell });
                                      setInspectDraft(cell.value ?? '');
                                    }}
                                    onDoubleClick={(e) => {
                                      e.stopPropagation();
                                      setInlineEditCell({ rowId: row.rowId, key });
                                      setInlineDraft(val);
                                    }}
                                    title="Click to inspect evidence · Double-click to edit inline"
                                    className={`group flex w-full min-w-[110px] items-center justify-between gap-2 rounded-lg px-2 py-1 text-left transition-colors hover:bg-[var(--cb-well)] ${
                                      needsReview ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : ''
                                    }`}
                                  >
                                    <span className="truncate">{val || <span className="cb-faint italic">empty</span>}</span>
                                    {cell?.confidence != null && (
                                      <span className="cb-faint text-[10px] opacity-0 group-hover:opacity-100">
                                        {Math.round(cell.confidence * 100)}%
                                      </span>
                                    )}
                                  </button>
                                )}
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-3 text-[11px]">
                            {(() => {
                              const fl = docFlagsMap[row.documentId];
                              if (!fl || fl.summary === 'Clean') return <span className="cb-faint">Clean</span>;
                              return <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">{fl.summary}</span>;
                            })()}
                          </td>
                          <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => verifyRow(row.rowId, row.reviewStatus === 'approved' ? 'needs_review' : 'approved')}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                row.reviewStatus === 'approved'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'cb-well'
                              }`}
                            >
                              {row.reviewStatus === 'approved' ? <CheckCircle2 size={12} /> : null}
                              {row.reviewStatus === 'approved' ? 'Verified' : 'Verify'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredRows.map((row) => (
                    <div key={row.rowId} className="rounded-2xl bg-[var(--cb-glass-2)] p-4">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold">{row.filename}</span>
                        <button
                          type="button"
                          onClick={() => verifyRow(row.rowId, row.reviewStatus === 'approved' ? 'needs_review' : 'approved')}
                          className="cb-well rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        >
                          {row.reviewStatus === 'approved' ? 'Verified' : 'Verify'}
                        </button>
                      </div>
                      <div className="grid gap-1.5">
                        {fields.map((f) => {
                          const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                          const cell = row.cells[key];
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => {
                                if (!cell) return;
                                setInspectCell({ row, field: f, cell });
                                setInspectDraft(cell.value ?? '');
                              }}
                              className="flex items-center justify-between rounded-lg px-2 py-1 text-left text-xs hover:bg-[var(--cb-well)]"
                            >
                              <span className="cb-muted">{f.name}</span>
                              <span className="font-semibold">{cell?.value || '—'}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Land>
          )}

          {tab === 'downloads' && (
            <div className="grid gap-5 lg:grid-cols-12">
              <Land i={0} className="cb-pane p-6 lg:col-span-7">
                <h2 className="text-base font-bold">Local Export Center</h2>
                <p className="cb-muted mb-4 text-xs">
                  Generate Excel XLSX, UTF-8 CSV, JSON, or Verification Reports locally in your browser.
                </p>

                <div className="grid gap-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Filename</label>
                      <input
                        type="text"
                        value={exportFilename}
                        onChange={(e) => setExportFilename(e.target.value)}
                        className="cb-input h-9 w-full rounded-xl px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Sheet Name (XLSX)</label>
                      <input
                        type="text"
                        value={exportSheetName}
                        onChange={(e) => setExportSheetName(e.target.value)}
                        className="cb-input h-9 w-full rounded-xl px-3 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4">
                    <div>
                      <div className="mb-1 text-xs font-semibold">Format</div>
                      <Segmented<'xlsx' | 'csv' | 'json'>
                        small
                        label="Export format"
                        items={[
                          { id: 'xlsx', label: 'Excel XLSX' },
                          { id: 'csv', label: 'CSV (UTF-8)' },
                          { id: 'json', label: 'JSON' },
                        ]}
                        value={exportFormat}
                        onChange={setExportFormat}
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-semibold">Scope</div>
                      <Segmented<'all' | 'selected' | 'report'>
                        small
                        label="Export scope"
                        items={[
                          { id: 'all', label: `All (${rows.length})` },
                          { id: 'selected', label: `Selected (${selectedRowIds.length})` },
                          { id: 'report', label: 'Audit Report' },
                        ]}
                        value={exportScope}
                        onChange={setExportScope}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 text-xs font-semibold">Column Headings Language</div>
                    <Segmented<'original' | 'en' | 'hi' | 'bilingual'>
                      small
                      label="Heading language"
                      items={[
                        { id: 'original', label: 'Original' },
                        { id: 'en', label: 'English' },
                        { id: 'hi', label: 'हिंदी' },
                        { id: 'bilingual', label: 'Bilingual' },
                      ]}
                      value={exportHeadingLang}
                      onChange={setExportHeadingLang}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-6 pt-1">
                    <label className="flex items-center gap-2 text-xs font-medium">
                      <Switch on={exportIncludeSource} onChange={setExportIncludeSource} label="Include source page" />
                      Include Page Reference
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium">
                      <Switch on={exportIncludeConf} onChange={setExportIncludeConf} label="Include confidence scores" />
                      Include Confidence
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium">
                      <Switch on={exportOnlyVerified} onChange={setExportOnlyVerified} label="Only verified rows" />
                      Only Verified Rows
                    </label>
                  </div>

                  {fields.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-xs font-semibold">Columns to Include ({exportSelectedCols.length}/{fields.length})</div>
                      <div className="flex flex-wrap gap-1.5">
                        {fields.map((f) => {
                          const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                          const on = exportSelectedCols.includes(key);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() =>
                                setExportSelectedCols((prev) =>
                                  prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
                                )
                              }
                              className={`h-7 rounded-full px-3 text-[11px] font-semibold transition-colors ${
                                on ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]' : 'cb-well cb-muted'
                              }`}
                            >
                              {f.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Live 3-Row Export Preview */}
                  {rows.length > 0 && fields.length > 0 && (
                    <div className="rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                      <div className="cb-muted mb-2 text-[11px] font-semibold">Live Export Preview (first 3 rows)</div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[11px]">
                          <thead>
                            <tr className="cb-muted border-b border-[var(--cb-line)]">
                              <th className="py-1.5 pr-2 font-semibold">Document</th>
                              {fields
                                .filter((f) => {
                                  const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                                  return exportSelectedCols.length === 0 || exportSelectedCols.includes(k);
                                })
                                .slice(0, 5)
                                .map((f) => {
                                  const c = exportHeadingLang === 'original' ? null : findCrossLangConcept(f.name);
                                  const h = !c
                                    ? f.name
                                    : exportHeadingLang === 'en'
                                      ? c.canonicalEn
                                      : exportHeadingLang === 'hi'
                                        ? c.canonicalHi
                                        : `${c.canonicalEn} / ${c.canonicalHi}`;
                                  return (
                                    <th key={f.key || f.name} className="py-1.5 px-2 font-semibold whitespace-nowrap">
                                      {h}
                                    </th>
                                  );
                                })}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--cb-line)]">
                            {(exportOnlyVerified ? rows.filter((r) => r.reviewStatus === 'approved') : rows)
                              .slice(0, 3)
                              .map((r) => (
                                <tr key={r.rowId}>
                                  <td className="py-1.5 pr-2 font-semibold whitespace-nowrap">{r.filename}</td>
                                  {fields
                                    .filter((f) => {
                                      const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                                      return exportSelectedCols.length === 0 || exportSelectedCols.includes(k);
                                    })
                                    .slice(0, 5)
                                    .map((f) => {
                                      const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                                      return (
                                        <td key={k} className="py-1.5 px-2 truncate max-w-[140px]">
                                          {r.cells[k]?.value || '—'}
                                        </td>
                                      );
                                    })}
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleGenerateExport}
                      disabled={rows.length === 0}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--cb-pill)] px-5 text-xs font-semibold text-[var(--cb-on-pill)] disabled:opacity-40"
                    >
                      <Download size={15} /> Generate & Download
                    </button>
                    {lastExport && (
                      <span className="cb-muted text-xs">
                        Last generated: <strong>{lastExport.name}</strong> ({lastExport.count} rows)
                      </span>
                    )}
                  </div>
                </div>
              </Land>

              <Land i={1} className="cb-pane p-6 lg:col-span-5">
                <h2 className="text-base font-bold">Open-Source & Self-Hosting</h2>
                <p className="cb-muted mb-4 text-xs">
                  ExtractMe is AGPL-3.0 open-source software. Run locally, self-host with Docker, or connect local Ollama.
                </p>

                <div className="grid gap-3 text-xs">
                  <div className="rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                    <div className="font-bold">Capabilities Detected</div>
                    <div className="cb-muted mt-1 space-y-1">
                      <div>WebAssembly / Workers: {typeof WebAssembly === 'object' ? 'Available' : 'Unavailable'}</div>
                      <div>WebGPU: {capabilities?.webgpu ? 'Supported' : 'CPU / WASM fallback'}</div>
                      <div>
                        Local Ollama:{' '}
                        {capabilities?.ollamaAvailable
                          ? `Connected (${capabilities.ollamaModels.length} models)`
                          : 'Not detected'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={refreshCapabilities}
                      className="cb-btn mt-2.5 h-7 rounded-full px-3 text-[11px] font-semibold"
                    >
                      <RefreshCw size={11} /> Re-check Hardware
                    </button>
                  </div>

                  <div className="rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                    <div className="font-bold">Self-Hosted Docker Deployment</div>
                    <code className="cb-muted mt-1.5 block rounded-lg bg-[var(--cb-well)] p-2 font-mono text-[11px]">
                      docker compose up -d --build
                    </code>
                  </div>

                  {pwaPrompt && (
                    <button
                      type="button"
                      onClick={async () => {
                        await pwaPrompt.prompt();
                        await pwaPrompt.userChoice;
                        setPwaPrompt(null);
                      }}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]"
                    >
                      <Download size={14} /> Install ExtractMe App (PWA)
                    </button>
                  )}
                </div>
              </Land>
            </div>
          )}

          {tab === 'settings' && (
            <div className="grid gap-5 lg:grid-cols-12">
              <Land i={0} className="cb-pane p-6 lg:col-span-7">
                <h2 className="text-base font-bold">Appearance & Theme</h2>
                <p className="cb-muted mb-5 text-xs">
                  Customize the Corbel workspace theme and color palette. Mono is default; Sage reflects Azrotix Green.
                </p>

                <div className="grid gap-5">
                  <div className="flex items-center justify-between gap-4 rounded-2xl bg-[var(--cb-glass-2)] p-4">
                    <div>
                      <div className="text-xs font-bold">Dark Mode</div>
                      <div className="cb-muted text-[11px]">Switch between light and dark surfaces</div>
                    </div>
                    <Switch on={theme === 'dark'} onChange={(v) => setTheme(v ? 'dark' : 'light')} label="Dark mode" />
                  </div>

                  <div>
                    <div className="mb-2 text-xs font-bold">Color Palette</div>
                    <PalettePicker value={palette} onChange={setPalette} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[var(--cb-glass-2)] p-4">
                    <div>
                      <div className="text-xs font-bold">Interface Language</div>
                      <div className="cb-muted text-[11px]">English, हिंदी, or Automatic browser detection</div>
                    </div>
                    <Segmented
                      small
                      label="Interface language"
                      items={[
                        { id: 'auto' as const, label: 'Auto' },
                        { id: 'en' as const, label: 'English' },
                        { id: 'hi' as const, label: 'हिंदी' },
                      ]}
                      value={uiLang}
                      onChange={setUiLang}
                    />
                  </div>
                </div>
              </Land>

              <Land i={1} className="cb-pane p-6 lg:col-span-5">
                <h2 className="text-base font-bold">Local Ollama & Privacy</h2>
                <p className="cb-muted mb-4 text-xs">
                  Optionally connect a local Ollama server. Documents never leave your machine.
                </p>

                <div className="grid gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Ollama Base URL</label>
                    <input
                      type="text"
                      value={ollamaUrl}
                      onChange={(e) => setOllamaUrl(e.target.value)}
                      className="cb-input h-9 w-full rounded-xl px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Local Model</label>
                    <input
                      type="text"
                      value={ollamaModel}
                      onChange={(e) => setOllamaModel(e.target.value)}
                      className="cb-input h-9 w-full rounded-xl px-3 text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                    <div>
                      <div className="text-xs font-bold">Local Session Recovery</div>
                      <div className="cb-muted text-[11px]">Save workspace in browser IndexedDB across refreshes</div>
                    </div>
                    <Switch on={persistSession} onChange={setPersistSession} label="Persist local session" />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                    <div>
                      <div className="text-xs font-bold">Local Self-Training ({learnedRulesCount} rules)</div>
                      <div className="cb-muted text-[11px]">Learn verified field labels locally in browser storage (never uploaded)</div>
                    </div>
                    <Switch on={selfTrainEnabled} onChange={setSelfTrainEnabled} label="Enable local self-training" />
                  </div>

                  {learnedRulesCount > 0 && (
                    <button
                      type="button"
                      onClick={resetLearnedMemory}
                      className="cb-btn h-8 w-full justify-center rounded-full text-xs font-semibold"
                    >
                      Reset Learned Memory ({learnedRulesCount})
                    </button>
                  )}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setClearConfirmOpen(true)}
                      className="cb-btn h-9 w-full justify-center rounded-full text-xs font-semibold text-rose-600 dark:text-rose-400"
                    >
                      <Trash2 size={14} /> Clear All Session Data
                    </button>
                  </div>
                </div>
              </Land>
            </div>
          )}

          {tab === 'help' && (
            <Land i={0} className="cb-pane p-6">
              <h2 className="text-base font-bold">About ExtractMe by Azrotix Media</h2>
              <p className="cb-muted mt-1 max-w-2xl text-xs leading-relaxed">
                ExtractMe is a free, open-source (AGPL-3.0), privacy-first document intelligence utility. All PDF parsing,
                image restoration, Hindi/English OCR, dynamic field discovery, and spreadsheet generation run locally in your
                browser or your own self-hosted infrastructure without paid AI APIs.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-[var(--cb-glass-2)] p-4">
                  <div className="text-xs font-bold">Supported Formats</div>
                  <p className="cb-muted mt-1 text-[11px]">
                    PDF (digital & scanned), JPG, PNG, TIFF, WEBP, DOCX, TXT, and ZIP archives.
                  </p>
                </div>
                <div className="rounded-2xl bg-[var(--cb-glass-2)] p-4">
                  <div className="text-xs font-bold">Languages</div>
                  <p className="cb-muted mt-1 text-[11px]">
                    Full English & Hindi (Devanagari) OCR, cross-language field matching, and UTF-8 Excel/CSV exports.
                  </p>
                </div>
                <div className="rounded-2xl bg-[var(--cb-glass-2)] p-4">
                  <div className="text-xs font-bold">Azrotix Media</div>
                  <p className="cb-muted mt-1 text-[11px]">
                    Developed by Azrotix Media. Visit{' '}
                    <a href="https://azrotixmedia.in" target="_blank" rel="noreferrer" className="underline">
                      azrotixmedia.in
                    </a>{' '}
                    or return to the{' '}
                    <a href="/" className="underline">
                      Home page
                    </a>
                    .
                  </p>
                </div>
              </div>
            </Land>
          )}
        </main>

        {/* Footer Watermark */}
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cb-line)] pt-4 text-[11px] cb-muted">
          <div className="flex items-center gap-2">
            <Globe size={12} />
            <span>ExtractMe · Any document. Meaningful data.</span>
          </div>
          <div>
            Dev by <strong>Azrotix Media</strong> · Visit{' '}
            <a href="https://azrotixmedia.in" target="_blank" rel="noreferrer" className="underline hover:text-[var(--cb-text)]">
              azrotixmedia.in
            </a>{' '}
            for more details
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Floating Navigation Dock */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full bg-[#111214] px-2 py-1.5 text-white shadow-[0_18px_40px_-10px_rgba(0,0,0,0.5)] ring-1 ring-white/10 lg:hidden"
      >
        {(['overview', 'documents', 'discover', 'results'] as ExtractMeTab[]).map((id) => {
          const item = DOCK_ITEMS.find((d) => d.id === id)!;
          const Icon = item.icon;
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors ${
                active ? 'bg-white text-[#111214]' : 'text-white/70'
              }`}
            >
              <Icon size={16} />
              {active && <span>{item.label}</span>}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          aria-label="More sections"
          className="grid h-9 w-9 place-items-center rounded-full text-white/75"
        >
          <MoreHorizontal size={18} />
        </button>
      </nav>

      {/* Mobile More Sheet */}
      <CorbelSheet open={mobileMoreOpen} onClose={() => setMobileMoreOpen(false)} title="Workspace Sections">
        <div className="grid gap-2">
          {DOCK_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setMobileMoreOpen(false);
                }}
                className={`flex items-center gap-3 rounded-2xl p-3 text-left text-sm font-semibold ${
                  tab === item.id ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]' : 'bg-[var(--cb-glass-2)]'
                }`}
              >
                <Icon size={18} />
                {item.label}
              </button>
            );
          })}
        </div>
      </CorbelSheet>

      {/* Document Inspection Side Sheet */}
      <CorbelSheet
        open={!!previewDoc}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.filename || 'Document Inspector'}
      >
        {previewDoc && (
          <div className="grid gap-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <span className="cb-well rounded-full px-2.5 py-1 font-semibold">
                {previewDoc.pages.length} page(s)
              </span>
              <span className="cb-well rounded-full px-2.5 py-1 font-semibold capitalize">
                {previewDoc.category || 'general'}
              </span>
              <span className="cb-well rounded-full px-2.5 py-1 font-semibold">
                {formatBytes(previewDoc.sizeBytes)}
              </span>
            </div>

            {previewDoc.pages[0]?.previewDataUrl && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="cb-muted mb-1 font-semibold">Original Page</div>
                  <img
                    src={previewDoc.pages[0].previewDataUrl}
                    alt="Original document"
                    className="w-full rounded-xl border border-[var(--cb-line)] object-contain"
                  />
                </div>
                {previewDoc.pages[0]?.enhancedDataUrl && (
                  <div>
                    <div className="cb-muted mb-1 font-semibold">Restored / Enhanced</div>
                    <img
                      src={previewDoc.pages[0].enhancedDataUrl}
                      alt="Enhanced document"
                      className="w-full rounded-xl border border-[var(--cb-line)] object-contain"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="cb-muted mb-1 font-semibold">Extracted Text</div>
              <pre className="cb-scroll max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-[var(--cb-glass-2)] p-3 font-mono text-[11px]">
                {previewDoc.combinedText || '(No text extracted)'}
              </pre>
            </div>
          </div>
        )}
      </CorbelSheet>

      {/* Cell Verification Side Sheet */}
      <CorbelSheet
        open={!!inspectCell}
        onClose={() => setInspectCell(null)}
        title={inspectCell ? `${inspectCell.field.name} — Verification` : 'Verify Value'}
        footer={
          inspectCell && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => navigateInspectRow('prev')}
                className="cb-btn h-9 rounded-full px-3.5 text-xs font-semibold"
              >
                ← Prev
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const key =
                      inspectCell.field.key || inspectCell.field.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                    updateCell(inspectCell.row.rowId, key, inspectDraft);
                    verifyRow(inspectCell.row.rowId, 'approved');
                    setInspectCell(null);
                    notify('success', 'Value updated & verified');
                  }}
                  className="cb-btn h-9 rounded-full px-3.5 text-xs font-semibold"
                >
                  <Check size={14} /> Save & Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const key =
                      inspectCell.field.key || inspectCell.field.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                    updateCell(inspectCell.row.rowId, key, inspectDraft);
                    verifyRow(inspectCell.row.rowId, 'approved');
                    navigateInspectRow('next_unverified');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)]"
                >
                  Save & Next Unverified →
                </button>
              </div>
            </div>
          )
        }
      >
        {inspectCell && (() => {
          const doc = docs.find((d) => d.id === inspectCell.row.documentId);
          const page = doc?.pages.find((p) => p.pageNumber === inspectCell.cell.pageNumber) || doc?.pages[0];
          return (
            <div className="grid gap-4 text-xs">
              <div>
                <div className="cb-muted mb-1 font-semibold">Document</div>
                <div className="font-bold">{inspectCell.row.filename} (Page {inspectCell.cell.pageNumber})</div>
              </div>

              <div>
                <label className="cb-muted mb-1 block font-semibold">Extracted Value (Editable)</label>
                <input
                  type="text"
                  value={inspectDraft}
                  onChange={(e) => setInspectDraft(e.target.value)}
                  className="cb-input h-10 w-full rounded-xl px-3 text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[var(--cb-glass-2)] p-3.5">
                <div>
                  <div className="cb-muted text-[11px]">Method</div>
                  <div className="font-semibold">{inspectCell.cell.method}</div>
                </div>
                <div>
                  <div className="cb-muted text-[11px]">Confidence</div>
                  <div className="font-semibold">
                    {inspectCell.cell.confidence != null ? `${Math.round(inspectCell.cell.confidence * 100)}%` : 'N/A'}
                  </div>
                </div>
                {inspectCell.cell.matchedAlias && (
                  <div className="col-span-2">
                    <div className="cb-muted text-[11px]">Matched Label</div>
                    <div className="font-semibold">{inspectCell.cell.matchedAlias}</div>
                  </div>
                )}
              </div>

              {inspectCell.cell.rawSourceText && (
                <div>
                  <div className="cb-muted mb-1 font-semibold">Source Evidence</div>
                  <div className="rounded-xl bg-[var(--cb-glass-2)] p-3 font-mono text-[11px]">
                    {inspectCell.cell.rawSourceText}
                  </div>
                </div>
              )}

              {page?.previewDataUrl && (
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="cb-muted font-semibold">Document Page Preview</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={processing.active}
                        onClick={async () => {
                          await reprocessDocument(inspectCell.row.documentId, 'deep');
                          setInspectCell(null);
                        }}
                        className="cb-btn h-7 rounded-full px-2.5 text-[11px] font-semibold disabled:opacity-40"
                      >
                        <RefreshCw size={11} /> Re-scan Deep
                      </button>
                      <button
                        type="button"
                        disabled={processing.active}
                        onClick={async () => {
                          await reprocessDocument(inspectCell.row.documentId, 'handwriting');
                          setInspectCell(null);
                        }}
                        className="cb-btn h-7 rounded-full px-2.5 text-[11px] font-semibold disabled:opacity-40"
                      >
                        Re-scan Handwriting
                      </button>
                    </div>
                  </div>
                  <img
                    src={page.enhancedDataUrl || page.previewDataUrl}
                    alt="Document page source"
                    className="w-full rounded-xl border border-[var(--cb-line)] object-contain"
                  />
                </div>
              )}
            </div>
          );
        })()}
      </CorbelSheet>

      {/* Clear Session Confirmation Sheet */}
      <CorbelSheet
        open={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        title="Clear All Session Data?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setClearConfirmOpen(false)}
              className="cb-btn h-9 rounded-full px-4 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                clearAllData();
                setClearConfirmOpen(false);
                setTab('overview');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-rose-600 px-4 text-xs font-semibold text-white"
            >
              Clear Everything
            </button>
          </>
        }
      >
        <p className="cb-muted text-xs leading-relaxed">
          This removes all uploaded documents, discovered fields, and extracted spreadsheet rows from browser memory. Nothing was ever uploaded to a server.
        </p>
      </CorbelSheet>

      {/* Merge Fields Sheet */}
      <CorbelSheet
        open={mergeSheetOpen}
        onClose={() => setMergeSheetOpen(false)}
        title={`Merge ${selectedForMerge.length} Fields`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setMergeSheetOpen(false)}
              className="cb-btn h-9 rounded-full px-4 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmMergeFields}
              disabled={!mergeNameDraft.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)] disabled:opacity-40"
            >
              <GitMerge size={13} /> Merge Fields
            </button>
          </>
        }
      >
        <div className="grid gap-3 text-xs">
          <p className="cb-muted">Combine equivalent labels into one canonical spreadsheet column.</p>
          <div>
            <label className="mb-1 block font-semibold">Canonical Field Name</label>
            <input
              type="text"
              value={mergeNameDraft}
              onChange={(e) => setMergeNameDraft(e.target.value)}
              className="cb-input h-10 w-full rounded-xl px-3 text-sm"
              autoFocus
            />
          </div>
        </div>
      </CorbelSheet>

      {/* Save Custom Template Sheet */}
      <CorbelSheet
        open={saveTplOpen}
        onClose={() => setSaveTplOpen(false)}
        title="Save Schema as Template"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSaveTplOpen(false)}
              className="cb-btn h-9 rounded-full px-4 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!tplNameDraft.trim()) return;
                saveCustomTemplate(tplNameDraft.trim(), 'Custom', tplDescDraft.trim() || `${fields.length} fields`, fields);
                setSaveTplOpen(false);
              }}
              disabled={!tplNameDraft.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)] disabled:opacity-40"
            >
              Save Template
            </button>
          </>
        }
      >
        <div className="grid gap-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Template Name</label>
            <input
              type="text"
              value={tplNameDraft}
              onChange={(e) => setTplNameDraft(e.target.value)}
              placeholder="e.g. College Admission Form"
              className="cb-input h-10 w-full rounded-xl px-3 text-sm"
              autoFocus
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Description</label>
            <input
              type="text"
              value={tplDescDraft}
              onChange={(e) => setTplDescDraft(e.target.value)}
              placeholder="Short note about this document type"
              className="cb-input h-10 w-full rounded-xl px-3 text-sm"
            />
          </div>
        </div>
      </CorbelSheet>

      {/* Find & Replace Sheet */}
      <CorbelSheet
        open={findReplaceOpen}
        onClose={() => setFindReplaceOpen(false)}
        title="Bulk Find & Replace"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFindReplaceOpen(false)}
              className="cb-btn h-9 rounded-full px-4 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="find-replace-form"
              disabled={!findText}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-pill)] px-4 text-xs font-semibold text-[var(--cb-on-pill)] disabled:opacity-40"
            >
              Replace All
            </button>
          </>
        }
      >
        <form id="find-replace-form" onSubmit={handleFindReplace} className="grid gap-3 text-xs">
          <p className="cb-muted">Replaces matching text across all extracted cells and As-Is sheets.</p>
          <div>
            <label className="mb-1 block font-semibold">Find Text</label>
            <input
              type="text"
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              placeholder="e.g. PROBABILILTY"
              className="cb-input h-10 w-full rounded-xl px-3 text-sm"
              autoFocus
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Replace With</label>
            <input
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder="e.g. PROBABILITY"
              className="cb-input h-10 w-full rounded-xl px-3 text-sm"
            />
          </div>
        </form>
      </CorbelSheet>

      {/* Quick Command Menu (Ctrl+K) */}
      <CorbelSheet open={cmdOpen} onClose={() => setCmdOpen(false)} title="Quick Navigation (Ctrl+K)">
        <div className="grid gap-2">
          {DOCK_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setCmdOpen(false);
                }}
                className={`flex items-center justify-between rounded-2xl p-3 text-left text-xs font-semibold ${
                  tab === item.id ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]' : 'bg-[var(--cb-glass-2)] hover:bg-[var(--cb-well)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon size={16} /> {tabLabel(item.id)}
                </span>
                <span className="opacity-60">Go →</span>
              </button>
            );
          })}
        </div>
      </CorbelSheet>
    </div>
  );
};
