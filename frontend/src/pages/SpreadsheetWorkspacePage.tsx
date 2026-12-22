import React, { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry, type ColDef } from 'ag-grid-community';
import {
  AlertTriangle,
  Check,
  Download,
  Eye,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import type { CellMeta, GridResponse } from '../types';

ModuleRegistry.registerModules([AllCommunityModule]);

export const SpreadsheetWorkspacePage: React.FC = () => {
  const { batchId } = useParams<{ batchId: string }>();
  const { activeWorkspace } = useAuth();
  const qc = useQueryClient();
  const wsId = activeWorkspace?.id || '';

  const [activeSheet, setActiveSheet] = useState('Main');
  const [quickFilter, setQuickFilter] = useState('');
  const [saveState, setSaveState] = useState<'Saved' | 'Saving...'>('Saved');
  const [selectedCell, setSelectedCell] = useState<{
    recordId: string;
    fieldKey: string;
    fieldName: string;
    row: Record<string, any>;
    meta?: CellMeta;
  } | null>(null);

  const [docPage, setDocPage] = useState(1);
  const [showCleanModal, setShowCleanModal] = useState(false);
  const [cleanOp, setCleanOp] = useState('trim_whitespace');
  const [cleanPreview, setCleanPreview] = useState<any>(null);
  const [calcTarget, setCalcTarget] = useState('calculated_percentage');
  const [calcExpr, setCalcExpr] = useState('obtained_marks / total_marks * 100');
  const [findTxt, setFindTxt] = useState('');
  const [replaceTxt, setReplaceTxt] = useState('');

  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFmt, setExportFmt] = useState<'xlsx' | 'csv' | 'json' | 'tsv'>('xlsx');
  const [expOpts, setExpOpts] = useState({
    include_confidence: true,
    include_source_filename: true,
    include_review_status: true,
    include_original_values: false,
  });

  const { data: gridData, isLoading } = useQuery<GridResponse>({
    queryKey: ['grid', wsId, batchId, activeSheet],
    queryFn: () => api.getGrid(wsId, batchId!, activeSheet),
    enabled: !!wsId && !!batchId,
  });

  const refreshGrid = () => qc.invalidateQueries({ queryKey: ['grid', wsId, batchId, activeSheet] });

  const colDefs = useMemo<ColDef[]>(() => {
    if (!gridData) return [];
    const baseCols: ColDef[] = [
      {
        headerName: '#',
        valueGetter: (p) => (p.node ? p.node.rowIndex! + 1 : ''),
        width: 55,
        pinned: 'left',
        editable: false,
        sortable: false,
        filter: false,
      },
      {
        headerName: 'Source File',
        field: '_source_filename',
        width: 170,
        editable: false,
      },
    ];

    const dynamicCols: ColDef[] = gridData.columns.map((c) => ({
      headerName: c.name,
      field: c.key,
      editable: true,
      sortable: true,
      filter: true,
      resizable: true,
      minWidth: 130,
      cellStyle: (params) => {
        const meta: CellMeta | undefined = params.data?._cells?.[c.key];
        if (!params.value && c.is_required) {
          return { backgroundColor: 'rgba(220, 38, 38, 0.08)' };
        }
        if (meta && meta.confidence !== null && meta.confidence < 70) {
          return { backgroundColor: 'rgba(217, 119, 6, 0.08)' };
        }
        return undefined;
      },
      cellRenderer: (params: any) => {
        const meta: CellMeta | undefined = params.data?._cells?.[c.key];
        const val = params.value;
        const conf = meta?.confidence;
        const dotColor =
          val === null || val === undefined || val === ''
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
            <span className="truncate">{val ?? ''}</span>
            <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} title={conf ? `Confidence: ${conf}%` : 'Missing'} />
          </div>
        );
      },
    }));

    const statusCol: ColDef = {
      headerName: 'Status',
      field: '_review_status',
      width: 115,
      editable: false,
    };

    return [...baseCols, ...dynamicCols, statusCol];
  }, [gridData]);

  const handleCellValueChanged = async (event: any) => {
    if (!batchId || !wsId) return;
    const fieldKey = event.colDef.field;
    const recordId = event.data._record_id;
    if (!fieldKey || fieldKey.startsWith('_')) return;

    setSaveState('Saving...');
    try {
      await api.editCell(wsId, batchId, {
        record_id: recordId,
        field_key: fieldKey,
        new_value: event.newValue === '' ? null : String(event.newValue ?? ''),
      });
      refreshGrid();
    } finally {
      setSaveState('Saved');
    }
  };

  const handleCellClicked = (event: any) => {
    const fieldKey = event.colDef?.field;
    if (!fieldKey || fieldKey.startsWith('_')) return;
    const meta: CellMeta | undefined = event.data?._cells?.[fieldKey];
    setSelectedCell({
      recordId: event.data._record_id,
      fieldKey,
      fieldName: event.colDef.headerName || fieldKey,
      row: event.data,
      meta,
    });
    setDocPage(meta?.evidence?.page_number || 1);
  };

  const runClean = async (previewOnly: boolean) => {
    if (!batchId || !wsId) return;
    const params: Record<string, any> = {};
    if (cleanOp === 'calculated_column') {
      params.target_key = calcTarget;
      params.target_name = calcTarget.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
      params.expression = calcExpr;
    } else if (cleanOp === 'find_replace') {
      params.find = findTxt;
      params.replace = replaceTxt;
    }
    const res = await api.cleanData(wsId, batchId, {
      operation: cleanOp,
      field_keys: [],
      params,
      preview_only: previewOnly,
    });
    if (previewOnly) {
      setCleanPreview(res);
    } else {
      setShowCleanModal(false);
      setCleanPreview(null);
      refreshGrid();
    }
  };

  const runExport = async () => {
    if (!batchId || !wsId) return;
    const res = await api.exportBatch(wsId, batchId, {
      format: exportFmt,
      ...expOpts,
    });
    setShowExportModal(false);
    window.open(res.download_url, '_blank');
  };

  const activeDocId = selectedCell?.meta?.evidence?.document_id || selectedCell?.row?._document_id;

  return (
    <div className="flex h-[calc(100vh-5.5rem)] flex-col gap-3">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-3">
          <div>
            <div className="text-sm font-semibold">{gridData?.batch?.name || 'Spreadsheet Workspace'}</div>
            <div className="text-[11px] text-[#71717A]">
              {saveState} · {gridData?.rows?.length || 0} rows
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-md border border-[#E4E4E7] bg-[#F8F9FB] p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
            {(gridData?.available_sheets || ['Main']).map((s) => (
              <button
                key={s}
                onClick={() => setActiveSheet(s)}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  activeSheet === s ? 'bg-white shadow-sm text-[#166534] dark:bg-zinc-800 dark:text-emerald-400' : 'text-[#71717A]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border border-[#E4E4E7] px-2.5 py-1 text-xs dark:border-zinc-700">
            <Search className="h-3.5 w-3.5 text-[#71717A]" />
            <input
              value={quickFilter}
              onChange={(e) => setQuickFilter(e.target.value)}
              placeholder="Search grid..."
              className="w-32 bg-transparent outline-none"
            />
          </div>

          <button
            onClick={async () => {
              await api.addRow(wsId, batchId!, activeSheet);
              refreshGrid();
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-2.5 py-1 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" /> Row
          </button>

          <button
            onClick={async () => {
              await api.undoRevision(wsId, batchId!);
              refreshGrid();
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-2.5 py-1 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>

          <button
            onClick={() => {
              setCleanPreview(null);
              setShowCleanModal(true);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-2.5 py-1 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <Sparkles className="h-3.5 w-3.5" /> Clean &amp; Transform
          </button>

          <button
            onClick={() => setShowExportModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-3 py-1 text-xs font-medium text-white hover:bg-[#14532D]"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
        </div>
      </div>

      {/* Main Split View: AG Grid (Left) + Document Evidence Viewer (Right) */}
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-hidden lg:grid-cols-12">
        <div className="flex flex-col overflow-hidden rounded-lg border border-[#E4E4E7] bg-white lg:col-span-8 dark:border-zinc-800 dark:bg-zinc-900">
          {gridData?.validation_issues && gridData.validation_issues.length > 0 && (
            <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{gridData.validation_issues.length} validation issue(s) detected. Review highlighted cells.</span>
            </div>
          )}

          <div className="flex-1 w-full">
            {isLoading ? (
              <div className="p-6 text-xs text-[#71717A]">Loading spreadsheet...</div>
            ) : (
              <AgGridReact
                rowData={gridData?.rows || []}
                columnDefs={colDefs}
                quickFilterText={quickFilter}
                onCellValueChanged={handleCellValueChanged}
                onCellClicked={handleCellClicked}
                stopEditingWhenCellsLoseFocus={true}
                undoRedoCellEditing={true}
                rowHeight={34}
                headerHeight={36}
              />
            )}
          </div>
        </div>

        {/* Right Panel: Document Evidence Viewer */}
        <div className="flex flex-col overflow-hidden rounded-lg border border-[#E4E4E7] bg-white lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between border-b border-[#E4E4E7] px-3 py-2 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Eye className="h-4 w-4 text-[#166534] dark:text-emerald-400" />
              <span>Document Evidence</span>
            </div>
            {selectedCell && (
              <div className="flex items-center gap-1">
                <button
                  onClick={async () => {
                    await api.approveRecord(wsId, batchId!, selectedCell.recordId, 'approved');
                    refreshGrid();
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[#166534] px-2 py-0.5 text-[11px] font-medium text-white hover:bg-[#14532D]"
                >
                  <Check className="h-3 w-3" /> Approve Row
                </button>
                <button
                  onClick={async () => {
                    await api.deleteRow(wsId, batchId!, selectedCell.recordId);
                    setSelectedCell(null);
                    refreshGrid();
                  }}
                  className="rounded p-1 text-[#71717A] hover:text-[#DC2626]"
                  title="Delete row"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {!selectedCell ? (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-[#71717A]">
              Click any cell in the spreadsheet to inspect its source document, page image, and extracted evidence.
            </div>
          ) : (
            <div className="flex flex-1 flex-col overflow-y-auto p-3 space-y-3 text-xs">
              <div className="rounded-md border border-[#E4E4E7] bg-[#F8F9FB] p-2.5 space-y-1 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Field:</span>
                  <span className="font-semibold">{selectedCell.fieldName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Current Value:</span>
                  <span className="font-medium">{selectedCell.meta?.value ?? 'null'}</span>
                </div>
                {selectedCell.meta?.is_edited && (
                  <div className="flex justify-between">
                    <span className="text-[#71717A]">Original Extracted:</span>
                    <span className="line-through text-[#71717A]">{selectedCell.meta.extracted_value ?? 'null'}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Confidence / Method:</span>
                  <span>
                    {selectedCell.meta?.confidence !== null && selectedCell.meta?.confidence !== undefined
                      ? `${selectedCell.meta.confidence}%`
                      : 'N/A'}{' '}
                    ({selectedCell.meta?.method || 'manual'})
                  </span>
                </div>
              </div>

              {selectedCell.meta?.evidence?.raw_source_text && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/30">
                  <div className="text-[11px] font-semibold text-[#166534] dark:text-emerald-400">
                    Raw Source Snippet (Page {selectedCell.meta.evidence.page_number})
                  </div>
                  <div className="mt-1 font-mono text-[11px] break-words">
                    {selectedCell.meta.evidence.raw_source_text}
                  </div>
                </div>
              )}

              {activeDocId && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium truncate">{selectedCell.row._source_filename}</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setDocPage((p) => Math.max(1, p - 1))}
                        className="rounded border border-[#E4E4E7] px-2 py-0.5 text-[11px] dark:border-zinc-700"
                      >
                        Prev
                      </button>
                      <span className="text-[11px]">Pg {docPage}</span>
                      <button
                        onClick={() => setDocPage((p) => p + 1)}
                        className="rounded border border-[#E4E4E7] px-2 py-0.5 text-[11px] dark:border-zinc-700"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                  <div className="relative overflow-hidden rounded border border-[#E4E4E7] bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950">
                    <img
                      src={`/api/v1/workspaces/${wsId}/documents/${activeDocId}/pages/${docPage}/image`}
                      alt={`Page ${docPage}`}
                      className="w-full h-auto"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Data Cleaning & Calculated Column Modal */}
      {showCleanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E4E4E7] bg-white p-5 shadow-lg dark:border-zinc-800 dark:bg-zinc-900">
            <h3 className="text-sm font-semibold">Data Cleaning &amp; Transformation</h3>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium">Operation</label>
                <select
                  value={cleanOp}
                  onChange={(e) => setCleanOp(e.target.value)}
                  className="mt-1 w-full rounded border border-[#E4E4E7] px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="trim_whitespace">Trim extra whitespace</option>
                  <option value="standardize_names">Standardize names (Title Case)</option>
                  <option value="standardize_phones">Standardize phone numbers</option>
                  <option value="normalize_dates">Normalize dates (YYYY-MM-DD)</option>
                  <option value="normalize_numbers">Normalize numeric format</option>
                  <option value="normalize_currency">Normalize currency (2 decimals)</option>
                  <option value="find_replace">Find &amp; Replace</option>
                  <option value="remove_duplicates">Remove duplicate rows</option>
                  <option value="remove_empty_rows">Remove empty rows</option>
                  <option value="calculated_column">Add Calculated Column</option>
                </select>
              </div>

              {cleanOp === 'find_replace' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={findTxt}
                    onChange={(e) => setFindTxt(e.target.value)}
                    placeholder="Find text"
                    className="rounded border border-[#E4E4E7] px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <input
                    value={replaceTxt}
                    onChange={(e) => setReplaceTxt(e.target.value)}
                    placeholder="Replace with"
                    className="rounded border border-[#E4E4E7] px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              )}

              {cleanOp === 'calculated_column' && (
                <div className="space-y-2">
                  <input
                    value={calcTarget}
                    onChange={(e) => setCalcTarget(e.target.value)}
                    placeholder="Target column key"
                    className="w-full rounded border border-[#E4E4E7] px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <input
                    value={calcExpr}
                    onChange={(e) => setCalcExpr(e.target.value)}
                    placeholder="e.g. obtained_marks / total_marks * 100"
                    className="w-full rounded border border-[#E4E4E7] px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
                  />
                </div>
              )}

              {cleanPreview && (
                <div className="rounded border border-[#E4E4E7] bg-[#F8F9FB] p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                  Preview: {cleanPreview.affected_cells ?? cleanPreview.affected_rows ?? 0} item(s) will be updated.
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 text-xs">
              <button
                onClick={() => setShowCleanModal(false)}
                className="rounded border border-[#E4E4E7] px-3 py-1.5 dark:border-zinc-700"
              >
                Cancel
              </button>
              <button
                onClick={() => runClean(true)}
                className="rounded border border-[#E4E4E7] px-3 py-1.5 font-medium dark:border-zinc-700"
              >
                Preview
              </button>
              <button
                onClick={() => runClean(false)}
                className="rounded bg-[#166534] px-3 py-1.5 font-medium text-white hover:bg-[#14532D]"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#E4E4E7] bg-white p-5 shadow-lg dark:border-zinc-800 dark:bg-zinc-900">
            <h3 className="text-sm font-semibold">Export Spreadsheet</h3>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium">Format</label>
                <select
                  value={exportFmt}
                  onChange={(e) => setExportFmt(e.target.value as any)}
                  className="mt-1 w-full rounded border border-[#E4E4E7] px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="xlsx">Excel (.xlsx)</option>
                  <option value="csv">CSV (.csv)</option>
                  <option value="json">JSON (.json)</option>
                  <option value="tsv">TSV (.tsv)</option>
                </select>
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={expOpts.include_source_filename}
                  onChange={(e) => setExpOpts((o) => ({ ...o, include_source_filename: e.target.checked }))}
                />
                Include source filenames
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={expOpts.include_confidence}
                  onChange={(e) => setExpOpts((o) => ({ ...o, include_confidence: e.target.checked }))}
                />
                Include confidence scores
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={expOpts.include_review_status}
                  onChange={(e) => setExpOpts((o) => ({ ...o, include_review_status: e.target.checked }))}
                />
                Include review status
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={expOpts.include_original_values}
                  onChange={(e) => setExpOpts((o) => ({ ...o, include_original_values: e.target.checked }))}
                />
                Include original extracted values
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2 text-xs">
              <button
                onClick={() => setShowExportModal(false)}
                className="rounded border border-[#E4E4E7] px-3 py-1.5 dark:border-zinc-700"
              >
                Cancel
              </button>
              <button
                onClick={runExport}
                className="rounded bg-[#166534] px-4 py-1.5 font-medium text-white hover:bg-[#14532D]"
              >
                Download
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
