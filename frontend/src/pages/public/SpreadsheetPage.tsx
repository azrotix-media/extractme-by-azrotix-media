import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry, type ColDef } from 'ag-grid-community';
import { Check, Copy, Download, Eye, LayoutGrid, Search, Table } from 'lucide-react';
import { useBrowserSession } from '../../context/BrowserSessionContext';
import type { BrowserExtractedCell, BrowserExtractedRow } from '../../engine/browserExtractor';
import { useToast } from '../../components/Toast';

ModuleRegistry.registerModules([AllCommunityModule]);

export const SpreadsheetPage: React.FC = () => {
  const { docs, fields, rows, selectedRowIds, setSelectedRowIds, updateCell, verifyRow } = useBrowserSession();
  const { notify } = useToast();

  const [viewMode, setViewMode] = useState<'grid' | 'cards'>('grid');
  const [quickFilter, setQuickFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'needs_review' | 'pending'>('all');
  const [selectedCell, setSelectedCell] = useState<{
    row: BrowserExtractedRow;
    fieldKey: string;
    fieldName: string;
    cell: BrowserExtractedCell;
  } | null>(null);
  const [viewPage, setViewPage] = useState(1);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => (statusFilter === 'all' ? true : r.reviewStatus === statusFilter));
  }, [rows, statusFilter]);

  const gridRows = useMemo(() => {
    return filteredRows.map((r) => {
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
  }, [filteredRows, fields]);

  const colDefs = useMemo<ColDef[]>(() => {
    const base: ColDef[] = [
      { headerName: '#', valueGetter: (p) => (p.node ? p.node.rowIndex! + 1 : ''), width: 52, pinned: 'left', editable: false, checkboxSelection: true, headerCheckboxSelection: true },
      { headerName: 'Source File', field: '_filename', width: 170, editable: false },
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
    return [...base, ...dyn, { headerName: 'Status', field: '_reviewStatus', width: 115, editable: false }];
  }, [fields]);

  const activeDoc = selectedCell ? docs.find((d) => d.id === selectedCell.row.documentId) : null;
  const activePage = activeDoc?.pages.find((p) => p.pageNumber === viewPage) || activeDoc?.pages[0];

  if (!rows.length) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-[#E4E4E7] bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <h1 className="text-base font-semibold">No Extracted Spreadsheet Data Yet</h1>
        <p className="mt-1.5 text-xs text-[#71717A] dark:text-zinc-400">
          Upload documents or load synthetic samples in the Workspace and click Extract to populate this grid.
        </p>
        <Link
          to="/workspace"
          className="dg-btn mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
        >
          Go to Workspace
        </Link>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-3">
      {/* Contextual Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border border-[#E4E4E7] px-2.5 py-1 text-xs dark:border-zinc-700">
            <Search className="h-3.5 w-3.5 text-[#71717A]" />
            <input
              value={quickFilter}
              onChange={(e) => setQuickFilter(e.target.value)}
              placeholder="Search grid..."
              className="w-36 bg-transparent outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="rounded-md border border-[#E4E4E7] bg-white px-2.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value="all">All rows ({rows.length})</option>
            <option value="needs_review">Needs Review</option>
            <option value="approved">Verified</option>
            <option value="pending">Pending</option>
          </select>

          {selectedRowIds.length > 0 && (
            <span className="text-xs text-[#166534] font-medium dark:text-emerald-400">
              {selectedRowIds.length} selected
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <div className="flex rounded-md border border-[#E4E4E7] p-0.5 dark:border-zinc-700">
            <button
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 ${viewMode === 'grid' ? 'bg-[#166534] text-white' : 'text-[#71717A]'}`}
            >
              <Table className="h-3.5 w-3.5" /> Grid
            </button>
            <button
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 ${viewMode === 'cards' ? 'bg-[#166534] text-white' : 'text-[#71717A]'}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Records
            </button>
          </div>

          <Link
            to="/exports"
            className="dg-btn inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-3 py-1.5 font-medium text-white hover:bg-[#14532D]"
          >
            <Download className="h-3.5 w-3.5" /> Export Center
          </Link>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-hidden lg:grid-cols-12">
        <div className="flex flex-col overflow-hidden rounded-lg border border-[#E4E4E7] bg-white lg:col-span-8 dark:border-zinc-800 dark:bg-zinc-900">
          {viewMode === 'grid' ? (
            <div className="flex-1 w-full">
              <AgGridReact
                rowData={gridRows}
                columnDefs={colDefs}
                quickFilterText={quickFilter}
                rowSelection="multiple"
                stopEditingWhenCellsLoseFocus={true}
                rowHeight={34}
                headerHeight={36}
                onSelectionChanged={(e) => {
                  const ids = e.api.getSelectedRows().map((r: any) => r._rowId);
                  setSelectedRowIds(ids);
                }}
                onCellValueChanged={(e) => {
                  const key = e.colDef.field;
                  if (!key || key.startsWith('_')) return;
                  updateCell(e.data._rowId, key, e.newValue === '' ? null : String(e.newValue ?? ''));
                  notify('success', 'Cell updated');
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
          ) : (
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {filteredRows.map((r) => (
                <div key={r.rowId} className="rounded-md border border-[#E4E4E7] p-3 text-xs dark:border-zinc-800">
                  <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-2 mb-2 dark:border-zinc-800">
                    <span className="font-semibold">{r.filename}</span>
                    <button
                      onClick={() => verifyRow(r.rowId, 'approved')}
                      className="rounded bg-[#166534] px-2 py-0.5 text-[11px] text-white"
                    >
                      Verify
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {fields.map((f) => {
                      const k = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
                      const c = r.cells[k];
                      return (
                        <div key={k} className="rounded bg-[#F8F9FB] p-2 dark:bg-zinc-950">
                          <div className="text-[10px] text-[#71717A]">{f.name}</div>
                          <div className="font-medium truncate">{c?.value ?? 'null'}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Source Evidence Panel */}
        <div className="flex flex-col overflow-hidden rounded-lg border border-[#E4E4E7] bg-white lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between border-b border-[#E4E4E7] px-3 py-2 dark:border-zinc-800">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Eye className="h-3.5 w-3.5 text-[#166534]" /> Source Evidence
            </span>
            {selectedCell && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(selectedCell.cell.value || '');
                    notify('info', 'Copied value to clipboard');
                  }}
                  className="rounded border border-[#E4E4E7] p-1 text-[#71717A] hover:text-[#18181B] dark:border-zinc-700"
                  title="Copy value"
                >
                  <Copy className="h-3 w-3" />
                </button>
                <button
                  onClick={() => verifyRow(selectedCell.row.rowId, 'approved')}
                  className="dg-btn inline-flex items-center gap-1 rounded bg-[#166534] px-2 py-0.5 text-[11px] font-medium text-white"
                >
                  <Check className="h-3 w-3" /> Verify Row
                </button>
              </div>
            )}
          </div>

          {!selectedCell ? (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-[#71717A]">
              Click any cell in the spreadsheet to inspect its source document, page preview, and confidence score.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
              <div className="rounded border border-[#E4E4E7] bg-[#F8F9FB] p-2.5 space-y-1 dark:border-zinc-800 dark:bg-zinc-950">
                <div><span className="text-[#71717A]">Field:</span> <strong>{selectedCell.fieldName}</strong></div>
                <div><span className="text-[#71717A]">Value:</span> {selectedCell.cell.value ?? 'null (not found)'}</div>
                {selectedCell.cell.correctionNote && (
                  <div className="text-[11px] text-[#D97706]">{selectedCell.cell.correctionNote} (Orig: {selectedCell.cell.originalValue})</div>
                )}
                <div><span className="text-[#71717A]">Confidence:</span> {selectedCell.cell.confidence ? `${selectedCell.cell.confidence}%` : 'N/A'} ({selectedCell.cell.method})</div>
                {activePage?.quality && (
                  <div className="text-[10px] text-[#71717A]">
                    Quality: {activePage.quality.blurSeverity} (Laplacian {activePage.quality.laplacianVariance}) · Pass: {activePage.ocrPassUsed}
                  </div>
                )}
              </div>
              {selectedCell.cell.rawSourceText && (
                <div className="rounded border border-emerald-200 bg-emerald-50/70 p-2.5 font-mono text-[11px] dark:border-emerald-900 dark:bg-emerald-950/30">
                  {selectedCell.cell.rawSourceText}
                </div>
              )}
              {activePage?.previewDataUrl && activePage?.enhancedDataUrl ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[10px] text-[#71717A] mb-1">Original</div>
                    <img src={activePage.previewDataUrl} alt="Original page" className="w-full rounded border border-[#E4E4E7] dark:border-zinc-800" />
                  </div>
                  <div>
                    <div className="text-[10px] text-[#166534] mb-1">Restored ({activePage.ocrPassUsed})</div>
                    <img src={activePage.enhancedDataUrl} alt="Enhanced page" className="w-full rounded border border-[#166534] dark:border-emerald-700" />
                  </div>
                </div>
              ) : activePage?.previewDataUrl ? (
                <img src={activePage.previewDataUrl} alt="Page preview" className="w-full rounded border border-[#E4E4E7] dark:border-zinc-800" />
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
    </div>
  );
};
