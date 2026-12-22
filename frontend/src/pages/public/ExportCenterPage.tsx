import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { CheckCircle2, Download, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { useBrowserSession } from '../../context/BrowserSessionContext';
import { sanitizeSpreadsheetValue } from '../../engine/browserExtractor';
import { findCrossLangConcept } from '../../engine/multilingual';
import { useToast } from '../../components/Toast';

export const ExportCenterPage: React.FC = () => {
  const { rows, fields, selectedRowIds } = useBrowserSession();
  const { notify } = useToast();

  const [format, setFormat] = useState<'xlsx' | 'csv' | 'json'>('xlsx');
  const [scope, setScope] = useState<'all' | 'selected' | 'report'>('all');
  const [filename, setFilename] = useState(`extractme_export_${new Date().toISOString().slice(0, 10)}`);
  const [sheetName, setSheetName] = useState('Extracted Data');
  const [selectedCols, setSelectedCols] = useState<string[]>(() =>
    fields.map((f) => f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'))
  );
  const [includeSource, setIncludeSource] = useState(true);
  const [includeConfidence, setIncludeConfidence] = useState(false);
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [headingLang, setHeadingLang] = useState<'original' | 'en' | 'hi' | 'bilingual'>('original');
  const [lastExport, setLastExport] = useState<{ name: string; count: number; error?: string } | null>(null);

  const exportRows = useMemo(() => {
    let base = rows;
    if (scope === 'selected' && selectedRowIds.length > 0) {
      const idSet = new Set(selectedRowIds);
      base = base.filter((r) => idSet.has(r.rowId));
    }
    if (onlyVerified) {
      base = base.filter((r) => r.reviewStatus === 'approved');
    }
    return base;
  }, [rows, scope, selectedRowIds, onlyVerified]);

  const activeFields = useMemo(() => {
    return fields.filter((f) => {
      const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      return selectedCols.includes(k);
    });
  }, [fields, selectedCols]);

  const toggleCol = (key: string) => {
    setSelectedCols((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleGenerate = () => {
    if (!exportRows.length) {
      notify('warning', 'No records match your export filter');
      return;
    }
    try {
      const cleanName = (filename.trim() || 'extractme_export').replace(/[^a-zA-Z0-9_-]+/g, '_');

      if (scope === 'report') {
        const report = {
          generated_at: new Date().toISOString(),
          total_records: exportRows.length,
          records: exportRows.map((r) => ({
            filename: r.filename,
            review_status: r.reviewStatus,
            fields: r.cells,
          })),
        };
        const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
        triggerBlobDownload(blob, `${cleanName}_verification_report.json`);
        setLastExport({ name: `${cleanName}_verification_report.json`, count: exportRows.length });
        notify('download', 'Verification report handed to browser download manager');
        return;
      }

      if (format === 'json') {
        const data = exportRows.map((r) => {
          const obj: Record<string, any> = {};
          if (includeSource) obj.source_filename = r.filename;
          for (const f of activeFields) {
            const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
            obj[k] = r.cells[k]?.value ?? null;
            if (includeConfidence) obj[`${k}_confidence`] = r.cells[k]?.confidence ?? null;
          }
          obj.review_status = r.reviewStatus;
          return obj;
        });
        triggerBlobDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${cleanName}.json`);
        setLastExport({ name: `${cleanName}.json`, count: exportRows.length });
        notify('download', `Generated ${cleanName}.json`);
        return;
      }

      const formatHeading = (name: string) => {
        if (headingLang === 'original') return name;
        const c = findCrossLangConcept(name);
        if (!c) return name;
        if (headingLang === 'en') return c.canonicalEn;
        if (headingLang === 'hi') return c.canonicalHi;
        return `${c.canonicalEn} (${c.canonicalHi})`;
      };

      const sheetData = exportRows.map((r) => {
        const rowObj: Record<string, string | number | null> = {};
        if (includeSource) rowObj['Source File'] = sanitizeSpreadsheetValue(r.filename);
        for (const f of activeFields) {
          const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
          const colTitle = formatHeading(f.name);
          rowObj[colTitle] = sanitizeSpreadsheetValue(r.cells[k]?.value);
          if (includeConfidence) rowObj[`${colTitle} Confidence`] = r.cells[k]?.confidence ?? null;
        }
        rowObj['Review Status'] = r.reviewStatus;
        return rowObj;
      });

      const ws = XLSX.utils.json_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, (sheetName.trim() || 'Extracted Data').slice(0, 31));

      if (format === 'csv') {
        const csv = XLSX.utils.sheet_to_csv(ws);
        triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${cleanName}.csv`);
        setLastExport({ name: `${cleanName}.csv`, count: exportRows.length });
        notify('download', `Generated ${cleanName}.csv`);
      } else {
        XLSX.writeFile(wb, `${cleanName}.xlsx`);
        setLastExport({ name: `${cleanName}.xlsx`, count: exportRows.length });
        notify('download', `Generated ${cleanName}.xlsx`);
      }
    } catch (err: any) {
      setLastExport({ name: filename, count: 0, error: err.message || 'Export failed' });
      notify('error', 'Export failed', err.message);
    }
  };

  if (!rows.length) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-[#E4E4E7] bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <FileSpreadsheet className="mx-auto h-8 w-8 text-[#71717A]" />
        <h1 className="mt-3 text-base font-semibold">Nothing to Export Yet</h1>
        <p className="mt-1 text-xs text-[#71717A]">Extract documents in the Workspace first to generate XLSX, CSV, or JSON files locally.</p>
        <Link to="/workspace" className="dg-btn mt-4 inline-block rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white">
          Go to Workspace
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Export &amp; Download Center</h1>
        <p className="text-xs text-[#71717A] dark:text-zinc-400">
          All files are generated locally in your browser with spreadsheet formula-injection protection.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 md:col-span-7 dark:border-zinc-800 dark:bg-zinc-900 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium">Output Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as any)}
                disabled={scope === 'report'}
                className="mt-1 w-full rounded border border-[#E4E4E7] bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="xlsx">Excel Workbook (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
                <option value="json">JSON (.json)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium">Record Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as any)}
                className="mt-1 w-full rounded border border-[#E4E4E7] bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="all">All records ({rows.length})</option>
                <option value="selected" disabled={selectedRowIds.length === 0}>
                  Selected rows ({selectedRowIds.length})
                </option>
                <option value="report">Verification Report (JSON)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium">Filename</label>
              <input
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                className="mt-1 w-full rounded border border-[#E4E4E7] px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block font-medium">Worksheet Name</label>
              <input
                value={sheetName}
                onChange={(e) => setSheetName(e.target.value)}
                className="mt-1 w-full rounded border border-[#E4E4E7] px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1.5">Included Columns</label>
            <div className="flex flex-wrap gap-2">
              {fields.map((f) => {
                const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                const checked = selectedCols.includes(k);
                return (
                  <label key={k} className="inline-flex items-center gap-1.5 rounded border border-[#E4E4E7] px-2 py-1 dark:border-zinc-700">
                    <input type="checkbox" checked={checked} onChange={() => toggleCol(k)} />
                    <span>{f.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 border-t border-[#E4E4E7] pt-3 dark:border-zinc-800">
            <div>
              <label className="block font-medium mb-1">Column Heading Language</label>
              <select
                value={headingLang}
                onChange={(e) => setHeadingLang(e.target.value as any)}
                className="w-full rounded border border-[#E4E4E7] bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="original">Original Document Language</option>
                <option value="en">English Column Headings</option>
                <option value="hi">Hindi Column Headings (हिंदी)</option>
                <option value="bilingual">Bilingual Headings (EN / हिंदी)</option>
              </select>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={includeSource} onChange={(e) => setIncludeSource(e.target.checked)} />
              Include source filenames
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={includeConfidence} onChange={(e) => setIncludeConfidence(e.target.checked)} />
              Include heuristic confidence scores
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={onlyVerified} onChange={(e) => setOnlyVerified(e.target.checked)} />
              Only include verified rows (exclude unverified)
            </label>
          </div>
        </div>

        {/* Summary & Download Action */}
        <div className="flex flex-col justify-between rounded-lg border border-[#E4E4E7] bg-white p-4 md:col-span-5 dark:border-zinc-800 dark:bg-zinc-900 text-xs">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Export Summary</h2>
            <div className="rounded-md border border-[#E4E4E7] bg-[#F8F9FB] p-3 space-y-1.5 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex justify-between"><span className="text-[#71717A]">Records:</span><strong>{exportRows.length}</strong></div>
              <div className="flex justify-between"><span className="text-[#71717A]">Columns:</span><strong>{activeFields.length}</strong></div>
              <div className="flex justify-between"><span className="text-[#71717A]">Format:</span><strong className="uppercase">{scope === 'report' ? 'JSON Report' : format}</strong></div>
              <div className="flex justify-between"><span className="text-[#71717A]">Processing:</span><span>100% Client-Side</span></div>
            </div>

            {lastExport && !lastExport.error && (
              <div className="rounded-md border border-emerald-200 bg-[#F0FDF4] p-3 text-[#166534] dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4" /> File Passed to Browser
                </div>
                <p className="mt-1 text-[11px]">
                  Generated <strong>{lastExport.name}</strong> ({lastExport.count} rows). Check your browser&apos;s download bar to save or open it.
                </p>
              </div>
            )}

            {lastExport?.error && (
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-[#DC2626] dark:border-red-900 dark:bg-red-950/40">
                <div>{lastExport.error}</div>
                <button onClick={handleGenerate} className="mt-2 inline-flex items-center gap-1 font-semibold underline">
                  <RefreshCw className="h-3 w-3" /> Retry Export
                </button>
              </div>
            )}
          </div>

          <button
            onClick={handleGenerate}
            disabled={exportRows.length === 0}
            className="dg-btn mt-4 flex w-full items-center justify-center gap-2 rounded-md bg-[#166534] py-2.5 font-medium text-white hover:bg-[#14532D] disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Generate &amp; Download
          </button>
        </div>
      </div>
    </div>
  );
};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
