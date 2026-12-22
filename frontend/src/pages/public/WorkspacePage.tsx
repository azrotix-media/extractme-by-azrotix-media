import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Cpu,
  FolderUp,
  GitMerge,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useBrowserSession } from '../../context/BrowserSessionContext';
import type { ProcessingMode } from '../../engine/aiProviders';
import { Dialog } from '../../components/Dialog';
import type { SchemaFieldDef } from '../../types';

export const WorkspacePage: React.FC = () => {
  const {
    docs,
    discoveredFields,
    uncertainFields,
    rejectedCandidates,
    rows,
    mode,
    setMode,
    ocrStrategy,
    setOcrStrategy,
    ocrLang,
    setOcrLang,
    capabilities,
    processing,
    addFiles,
    loadSyntheticMixedSamples,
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
  } = useBrowserSession();

  const navigate = useNavigate();
  const [dragging, setDragging] = useState(false);
  const [fieldSearch, setFieldSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'coverage' | 'confidence' | 'name'>('coverage');

  // Custom field dialog
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customType, setCustomType] = useState<SchemaFieldDef['data_type']>('text');

  // Merge dialog
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeName, setMergeName] = useState('');
  const [showDebug, setShowDebug] = useState(false);

  const categories = useMemo(() => {
    const cats = new Set(discoveredFields.map((f) => f.category));
    return ['all', ...Array.from(cats)];
  }, [discoveredFields]);

  const visibleFields = useMemo(() => {
    return discoveredFields
      .filter((f) => (categoryFilter === 'all' ? true : f.category === categoryFilter))
      .filter(
        (f) =>
          !fieldSearch ||
          f.displayName.toLowerCase().includes(fieldSearch.toLowerCase()) ||
          f.originalLabels.some((l) => l.toLowerCase().includes(fieldSearch.toLowerCase()))
      )
      .sort((a, b) => {
        if (sortBy === 'coverage') return b.coveragePct - a.coveragePct || b.confidence - a.confidence;
        if (sortBy === 'confidence') return b.confidence - a.confidence;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [discoveredFields, categoryFilter, fieldSearch, sortBy]);

  const selectedCount = discoveredFields.filter((f) => f.selected).length;
  const selectedIds = discoveredFields.filter((f) => f.selected).map((f) => f.id);
  const hasEstimated = discoveredFields.some((f) => f.isEstimatedCoverage);

  const currentPipelineStep = rows.length > 0 ? 5 : discoveredFields.length > 0 ? 3 : docs.length > 0 ? 2 : 1;

  const handleExtract = async () => {
    const ok = await runExtraction();
    if (ok) navigate('/spreadsheet');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header & Pipeline Progress */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Intelligent Document Workspace</h1>
          <p className="text-xs text-[#71717A] dark:text-zinc-400">
            Upload any folder, ZIP archive, or batch of documents — DocGrid discovers available fields automatically.
          </p>
        </div>
        {rows.length > 0 && (
          <button
            onClick={() => navigate('/spreadsheet')}
            className="dg-btn inline-flex items-center gap-1.5 rounded-md border border-[#166534] bg-[#F0FDF4] px-3 py-1.5 text-xs font-medium text-[#166534] dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            Open Spreadsheet ({rows.length}) <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* 6-Stage Pipeline Bar */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-[11px]">
        {['1. Upload', '2. Discover', '3. Select Fields', '4. Extract', '5. Review', '6. Export'].map((label, i) => {
          const active = i + 1 <= currentPipelineStep;
          return (
            <div
              key={label}
              className={`rounded-md border px-2.5 py-1.5 font-medium text-center transition-colors ${
                active
                  ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'border-[#E4E4E7] bg-white text-[#71717A] dark:border-zinc-800 dark:bg-zinc-900'
              }`}
            >
              {label}
            </div>
          );
        })}
      </div>

      {/* Live Multi-Stage Progress */}
      {processing.active && (
        <div className="rounded-lg border border-[#166534]/40 bg-white p-4 shadow-sm dark:border-emerald-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-semibold text-[#166534] dark:text-emerald-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              {processing.stage}...
            </span>
            <button onClick={cancelProcessing} className="inline-flex items-center gap-1 text-[#DC2626] hover:underline">
              <XCircle className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full bg-[#166534] transition-all duration-200"
              style={{ width: `${Math.round(((processing.completed + processing.failed) / Math.max(1, processing.total)) * 100)}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-[#71717A]">
            <span className="truncate">{processing.currentDocument}</span>
            <span>
              {processing.completed}/{processing.total} docs · {(processing.elapsedMs / 1000).toFixed(1)}s
            </span>
          </div>
        </div>
      )}

      {/* Stage 1: Upload Files / Folder / ZIP */}
      <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Stage A: Upload Documents, Folder, or ZIP ({docs.length} loaded)</h2>
          <button
            onClick={loadSyntheticMixedSamples}
            disabled={processing.active}
            className="text-xs font-medium text-[#166534] hover:underline disabled:opacity-50 dark:text-emerald-400"
          >
            Load Mixed Synthetic Folder (Invoice + Marksheet + Resume)
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files, true);
          }}
          className={`flex flex-col items-center justify-center rounded-md border-2 border-dashed p-5 text-center transition-colors ${
            dragging
              ? 'border-[#166534] bg-[#F0FDF4] dark:border-emerald-500 dark:bg-emerald-950/30'
              : 'border-[#E4E4E7] bg-[#F8F9FB] dark:border-zinc-700 dark:bg-zinc-950'
          }`}
        >
          <p className="text-xs font-medium">Drop PDF, Image, DOCX, TXT, or ZIP archives here</p>
          <p className="mt-0.5 text-[11px] text-[#71717A]">
            Field discovery runs automatically in your browser with zero predefined columns
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <label className="dg-btn inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[#166534] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#14532D]">
              <Upload className="h-3.5 w-3.5" /> Select Files / ZIP
              <input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.zip"
                className="hidden"
                onChange={(e) => e.target.files && addFiles(e.target.files, true)}
              />
            </label>
            <label className="dg-btn inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#E4E4E7] bg-white px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900">
              <FolderUp className="h-3.5 w-3.5" /> Select Folder
              <input
                type="file"
                multiple
                {...({ webkitdirectory: '', directory: '' } as any)}
                className="hidden"
                onChange={(e) => e.target.files && addFiles(e.target.files, true)}
              />
            </label>
          </div>
        </div>

        {docs.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
              {docs.slice(0, 12).map((d) => (
                <span
                  key={d.id}
                  className="inline-flex items-center gap-1 rounded border border-[#E4E4E7] bg-[#F8F9FB] px-2 py-0.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <span className="truncate max-w-[140px]" title={d.relativePath || d.filename}>
                    {d.relativePath || d.filename}
                  </span>
                  <button onClick={() => removeDocument(d.id)} className="text-[#71717A] hover:text-[#DC2626]">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {docs.length > 12 && <span className="text-[11px] text-[#71717A]">+{docs.length - 12} more</span>}
            </div>
            <div className="flex items-center gap-2">
              {hasEstimated && (
                <button
                  onClick={() => runDiscovery(true)}
                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800"
                >
                  <Sparkles className="h-3 w-3" /> Run Exhaustive Scan ({docs.length} docs)
                </button>
              )}
              <button
                onClick={() => runDiscovery(true)}
                className="inline-flex items-center gap-1 rounded border border-[#E4E4E7] px-2.5 py-1 text-[11px] font-medium hover:bg-zinc-50 dark:border-zinc-700"
              >
                <RefreshCw className="h-3 w-3" /> Re-Discover Fields
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Stage 2: Intelligent Field Selection Interface */}
      {discoveredFields.length > 0 && (
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">
                Stage B: Select Discovered Fields ({selectedCount} of {discoveredFields.length} selected)
              </h2>
              <p className="text-[11px] text-[#71717A]">
                {hasEstimated
                  ? 'Estimated coverage from sample documents. Run Exhaustive Scan for exact counts.'
                  : 'Exact coverage measured across all uploaded documents.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                onClick={() => selectAllDiscovered(true)}
                className="rounded border border-[#E4E4E7] px-2.5 py-1 hover:bg-zinc-50 dark:border-zinc-700"
              >
                Select All
              </button>
              <button
                onClick={() => selectAllDiscovered(false)}
                className="rounded border border-[#E4E4E7] px-2.5 py-1 hover:bg-zinc-50 dark:border-zinc-700"
              >
                Deselect All
              </button>
              <button
                disabled={selectedIds.length < 2}
                onClick={() => {
                  const first = discoveredFields.find((f) => f.selected);
                  setMergeName(first?.displayName || 'Merged Field');
                  setMergeOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded border border-[#E4E4E7] px-2.5 py-1 disabled:opacity-40 hover:bg-zinc-50 dark:border-zinc-700"
              >
                <GitMerge className="h-3.5 w-3.5" /> Merge Selected ({selectedIds.length})
              </button>
              <button
                onClick={() => setCustomOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-[#E4E4E7] px-2.5 py-1 hover:bg-zinc-50 dark:border-zinc-700"
              >
                <Plus className="h-3.5 w-3.5" /> Custom Field
              </button>
            </div>
          </div>

          {/* Search, Category Filter & Sort */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex flex-1 min-w-[200px] items-center gap-1.5 rounded-md border border-[#E4E4E7] px-2.5 py-1.5 dark:border-zinc-700">
              <Search className="h-3.5 w-3.5 text-[#71717A]" />
              <input
                value={fieldSearch}
                onChange={(e) => setFieldSearch(e.target.value)}
                placeholder="Search discovered fields or original labels..."
                className="w-full bg-transparent outline-none"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-[#E4E4E7] bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'all' ? 'All Categories' : c.replace('_', ' ')}
                </option>
              ))}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="rounded-md border border-[#E4E4E7] bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option value="coverage">Sort: Coverage</option>
              <option value="confidence">Sort: Confidence</option>
              <option value="name">Sort: Name</option>
            </select>
          </div>

          {/* Field Selection List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-[#E4E4E7] rounded-md border border-[#E4E4E7] text-xs dark:border-zinc-800 dark:divide-zinc-800">
            {visibleFields.map((f) => (
              <div
                key={f.id}
                className={`dg-modal-enter grid grid-cols-12 items-center gap-2 px-3 py-2.5 ${
                  f.selected ? 'bg-[#F0FDF4]/50 dark:bg-emerald-950/20' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                }`}
              >
                <div className="col-span-5 sm:col-span-4 flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={f.selected}
                    onChange={() => toggleDiscoveredField(f.id)}
                    aria-label={`Select ${f.displayName}`}
                  />
                  <div className="min-w-0 flex-1">
                    <input
                      value={f.displayName}
                      onChange={(e) => renameDiscoveredField(f.id, e.target.value)}
                      className="w-full bg-transparent font-semibold outline-none focus:underline"
                    />
                    <div className="truncate text-[10px] text-[#71717A]">
                      Labels: {f.originalLabels.join(', ')}
                    </div>
                  </div>
                </div>

                <div className="col-span-3 sm:col-span-2">
                  <div className="font-medium">
                    {f.documentCount}/{f.totalAnalyzed} ({f.coveragePct}%)
                  </div>
                  <div className="text-[10px] text-[#71717A]">
                    {f.isEstimatedCoverage ? 'Estimated' : 'Exact'} · {f.category.replace('_', ' ')}
                  </div>
                </div>

                <div className="hidden sm:block sm:col-span-3 truncate text-[#71717A] font-mono text-[11px]">
                  {f.sampleValues[0] || '(no sample)'}
                </div>

                <div className="col-span-2 text-center">
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] dark:bg-zinc-800">{f.dataType}</span>
                  <div className="text-[10px] text-[#71717A] mt-0.5">{f.confidence}% conf</div>
                </div>

                <div className="col-span-2 sm:col-span-1 flex items-center justify-end gap-1">
                  <button onClick={() => reorderDiscoveredField(f.id, 'up')} className="p-0.5 text-[#71717A] hover:text-[#18181B]" title="Move up">
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button onClick={() => reorderDiscoveredField(f.id, 'down')} className="p-0.5 text-[#71717A] hover:text-[#18181B]" title="Move down">
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button onClick={() => removeDiscoveredField(f.id)} className="p-0.5 text-[#71717A] hover:text-[#DC2626]" title="Remove">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Engine Settings & Primary Start Extraction CTA */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] pt-3 text-xs dark:border-zinc-800">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-[#166534]" />
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as ProcessingMode)}
                  className="rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="basic">Basic (OCR + Rules)</option>
                  <option value="browser_ai">Browser AI ({capabilities?.webgpu ? 'WebGPU' : 'WASM'})</option>
                  <option value="local_ollama">Local AI (Ollama {capabilities?.ollamaAvailable ? 'Ready' : 'Offline'})</option>
                </select>
              </label>

              <select
                value={ocrStrategy}
                onChange={(e) => setOcrStrategy(e.target.value as any)}
                className="rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-950"
                title="Image Restoration & OCR Strategy"
              >
                <option value="fast">Fast (Clean Docs)</option>
                <option value="smart">Smart (Auto Quality + Adaptive)</option>
                <option value="deep">Deep Scan (Multi-Pass Restoration)</option>
                <option value="handwriting">Handwriting (Line Segmentation)</option>
              </select>

              <select
                value={ocrLang}
                onChange={(e) => setOcrLang(e.target.value)}
                className="rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="eng">English (eng)</option>
                <option value="hin">Hindi (hin)</option>
                <option value="eng+hin">English + Hindi</option>
              </select>
            </div>

            <button
              onClick={handleExtract}
              disabled={processing.active || selectedCount === 0}
              className="dg-btn inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-5 py-2 font-medium text-white hover:bg-[#14532D] disabled:opacity-40"
            >
              <CheckCircle2 className="h-4 w-4" />
              Start Extraction ({selectedCount} {selectedCount === 1 ? 'field' : 'fields'})
            </button>
          </div>

          <div className="flex justify-end pt-1">
            <button
              onClick={() => setShowDebug((v) => !v)}
              className="text-[11px] text-[#71717A] hover:text-[#18181B] underline dark:hover:text-zinc-200"
            >
              {showDebug ? 'Hide Developer Debug Trace' : 'Show Developer Debug Trace (Local Only)'}
            </button>
          </div>
        </div>
      )}

      {/* Developer Debugging Panel (Local Only) */}
      {showDebug && docs.length > 0 && (
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 text-xs space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="font-semibold">Developer Debugging Trace (100% Local)</div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <div className="font-medium text-[#71717A] mb-1">
                Rejected Candidates ({rejectedCandidates.length})
              </div>
              <div className="max-h-40 overflow-y-auto rounded border border-[#E4E4E7] bg-[#F8F9FB] p-2 font-mono text-[11px] space-y-1 dark:border-zinc-800 dark:bg-zinc-950">
                {rejectedCandidates.length === 0 ? (
                  <span className="text-[#71717A]">None</span>
                ) : (
                  rejectedCandidates.map((r, i) => (
                    <div key={i}>
                      <span className="text-[#DC2626]">{r.reason}</span>: &quot;{r.label}&quot; ({r.sourceDoc})
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <div className="font-medium text-[#71717A] mb-1">
                Uncertain Candidates ({uncertainFields.length}) &amp; Spatial Lines (Doc 1)
              </div>
              <div className="max-h-40 overflow-y-auto rounded border border-[#E4E4E7] bg-[#F8F9FB] p-2 font-mono text-[11px] space-y-1 dark:border-zinc-800 dark:bg-zinc-950">
                {docs[0]?.pages[0]?.lines?.slice(0, 12).map((ln, i) => (
                  <div key={i} className="truncate">
                    [{ln.columns.length} col(s)] {ln.text}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Field Dialog */}
      <Dialog
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        title="Add Custom Field"
        maxWidth="max-w-sm"
        footer={
          <>
            <button onClick={() => setCustomOpen(false)} className="rounded border px-3 py-1.5 text-xs dark:border-zinc-700">Cancel</button>
            <button
              onClick={() => {
                if (!customName.trim()) return;
                addCustomDiscoveredField(customName.trim(), customType);
                setCustomName('');
                setCustomOpen(false);
              }}
              className="rounded bg-[#166534] px-3 py-1.5 text-xs font-medium text-white"
            >
              Add Field
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Field name"
            className="w-full rounded border border-[#E4E4E7] px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
          />
          <select
            value={customType}
            onChange={(e) => setCustomType(e.target.value as any)}
            className="w-full rounded border border-[#E4E4E7] px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
          >
            {['text', 'identifier', 'currency', 'integer', 'decimal', 'date', 'email', 'phone', 'percentage'].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
      </Dialog>

      {/* Merge Fields Dialog */}
      <Dialog
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title={`Merge ${selectedIds.length} Selected Fields`}
        maxWidth="max-w-sm"
        footer={
          <>
            <button onClick={() => setMergeOpen(false)} className="rounded border px-3 py-1.5 text-xs dark:border-zinc-700">Cancel</button>
            <button
              onClick={() => {
                if (!mergeName.trim()) return;
                mergeDiscoveredFields(selectedIds, mergeName.trim());
                setMergeOpen(false);
              }}
              className="rounded bg-[#166534] px-3 py-1.5 text-xs font-medium text-white"
            >
              Merge Fields
            </button>
          </>
        }
      >
        <p className="text-[#71717A] mb-2">Enter the canonical name for the merged field:</p>
        <input
          value={mergeName}
          onChange={(e) => setMergeName(e.target.value)}
          className="w-full rounded border border-[#E4E4E7] px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
        />
      </Dialog>
    </div>
  );
};
