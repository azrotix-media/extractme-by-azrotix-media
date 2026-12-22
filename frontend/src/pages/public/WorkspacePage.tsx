import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileText,
  FileUp,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useBrowserSession } from '../../context/BrowserSessionContext';
import { parseNaturalLanguageFields } from '../../engine/browserExtractor';
import type { ProcessingMode } from '../../engine/aiProviders';
import { useToast } from '../../components/Toast';

export const WorkspacePage: React.FC = () => {
  const {
    docs,
    fields,
    setFields,
    rows,
    mode,
    setMode,
    ocrLang,
    setOcrLang,
    capabilities,
    processing,
    addFiles,
    loadSyntheticSamples,
    runExtraction,
    cancelProcessing,
    removeDocument,
    templates,
    applyTemplate,
  } = useBrowserSession();

  const { notify } = useToast();
  const navigate = useNavigate();
  const [dragging, setDragging] = useState(false);
  const [nlPrompt, setNlPrompt] = useState('');

  const handleExtract = async () => {
    const ok = await runExtraction();
    if (ok) {
      navigate('/spreadsheet');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Extraction Workspace</h1>
          <p className="text-xs text-[#71717A] dark:text-zinc-400">
            Drop documents, configure target columns, and extract structured data locally in your browser.
          </p>
        </div>
        {rows.length > 0 && (
          <button
            onClick={() => navigate('/spreadsheet')}
            className="dg-btn inline-flex items-center gap-1.5 rounded-md border border-[#166534] bg-[#F0FDF4] px-3 py-1.5 text-xs font-medium text-[#166534] hover:bg-[#DCFCE7] dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            View {rows.length} Extracted Row(s) <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Real Multi-Stage Processing Progress */}
      {processing.active && (
        <div className="rounded-lg border border-[#166534]/40 bg-white p-4 shadow-sm dark:border-emerald-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#166534] dark:text-emerald-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{processing.stage}...</span>
            </div>
            <button
              onClick={cancelProcessing}
              className="inline-flex items-center gap-1 text-[#DC2626] hover:underline"
            >
              <XCircle className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full bg-[#166534] transition-all duration-200"
              style={{ width: `${Math.round(((processing.completed + processing.failed) / Math.max(1, processing.total)) * 100)}%` }}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#71717A]">
            <span className="truncate">Current: {processing.currentDocument}</span>
            <span>
              {processing.completed}/{processing.total} completed
              {processing.failed > 0 ? ` · ${processing.failed} failed` : ''} · {(processing.elapsedMs / 1000).toFixed(1)}s
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Upload Panel */}
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">1. Documents ({docs.length})</h2>
            <button
              onClick={loadSyntheticSamples}
              disabled={processing.active}
              className="text-xs font-medium text-[#166534] hover:underline disabled:opacity-50 dark:text-emerald-400"
            >
              Load Synthetic Samples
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
              addFiles(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center rounded-md border-2 border-dashed p-6 text-center transition-colors ${
              dragging
                ? 'border-[#166534] bg-[#F0FDF4] dark:border-emerald-500 dark:bg-emerald-950/30'
                : 'border-[#E4E4E7] bg-[#F8F9FB] dark:border-zinc-700 dark:bg-zinc-950'
            }`}
          >
            <FileUp className={`h-6 w-6 ${dragging ? 'text-[#166534] scale-110' : 'text-[#71717A]'} transition-transform`} />
            <p className="mt-2 text-xs font-medium">Drag &amp; drop PDF, PNG, JPG, WEBP, DOCX, or TXT</p>
            <p className="mt-0.5 text-[11px] text-[#71717A]">Processed locally in browser memory</p>
            <label className="dg-btn mt-3 cursor-pointer rounded-md bg-[#166534] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#14532D]">
              Choose Files
              <input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt"
                className="hidden"
                onChange={(e) => e.target.files && addFiles(e.target.files)}
              />
            </label>
          </div>

          {docs.length === 0 ? (
            <div className="rounded-md border border-[#E4E4E7] bg-[#F8F9FB] p-4 text-center text-xs text-[#71717A] dark:border-zinc-800 dark:bg-zinc-950">
              No documents loaded yet. Drop files above or load synthetic samples to test immediately.
            </div>
          ) : (
            <div className="max-h-52 overflow-y-auto divide-y divide-[#E4E4E7] rounded-md border border-[#E4E4E7] text-xs dark:border-zinc-800 dark:divide-zinc-800">
              {docs.map((d) => (
                <div key={d.id} className="flex items-center justify-between px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {d.filename}
                      {d.isDuplicate && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">
                          Duplicate SHA-256
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      {d.pages.length} page(s) · {(d.sizeBytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <button
                    onClick={() => removeDocument(d.id)}
                    className="p-1 text-[#71717A] hover:text-[#DC2626]"
                    aria-label={`Remove ${d.filename}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Schema & Engine Panel */}
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">2. Columns &amp; Extraction Engine</h2>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {templates.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  onClick={() => applyTemplate(t)}
                  className="dg-btn rounded border border-[#E4E4E7] px-2 py-0.5 hover:border-[#166534] dark:border-zinc-700"
                >
                  {t.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              value={nlPrompt}
              onChange={(e) => setNlPrompt(e.target.value)}
              placeholder="Natural language: e.g. Extract student name, registration no, total marks, percentage..."
              className="flex-1 rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
            />
            <button
              onClick={() => {
                const parsed = parseNaturalLanguageFields(nlPrompt);
                if (parsed.length) {
                  setFields(parsed);
                  notify('success', `Parsed ${parsed.length} column(s) from instruction`);
                } else {
                  notify('warning', 'Could not parse columns', 'Try comma-separated field names.');
                }
              }}
              className="dg-btn inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Sparkles className="h-3.5 w-3.5" /> Parse
            </button>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {fields.map((f, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 items-center gap-2 rounded-md border border-[#E4E4E7] bg-[#F8F9FB] p-2 text-xs dark:border-zinc-800 dark:bg-zinc-950"
              >
                <input
                  value={f.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFields((prev) => prev.map((it, i) => (i === idx ? { ...it, name: val, key: undefined } : it)));
                  }}
                  placeholder="Column Name"
                  className="col-span-4 rounded border border-[#E4E4E7] bg-white px-2 py-1 outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-900"
                />
                <select
                  value={f.data_type}
                  onChange={(e) => {
                    const dt = e.target.value as any;
                    setFields((prev) => prev.map((it, i) => (i === idx ? { ...it, data_type: dt } : it)));
                  }}
                  className="col-span-3 rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {['text', 'identifier', 'currency', 'integer', 'decimal', 'date', 'email', 'phone', 'percentage'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <input
                  value={(f.alternative_labels || []).join(', ')}
                  onChange={(e) => {
                    const arr = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                    setFields((prev) => prev.map((it, i) => (i === idx ? { ...it, alternative_labels: arr } : it)));
                  }}
                  placeholder="Alt labels (comma sep)"
                  className="col-span-4 rounded border border-[#E4E4E7] bg-white px-2 py-1 outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-900"
                />
                <button
                  onClick={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 flex justify-end text-[#71717A] hover:text-[#DC2626]"
                  aria-label="Remove column"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <button
              onClick={() => setFields((prev) => [...prev, { name: 'New Column', data_type: 'text', is_required: false, alternative_labels: [] }])}
              className="dg-btn inline-flex items-center gap-1 rounded border border-[#E4E4E7] px-2.5 py-1 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Column
            </button>
          </div>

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
                value={ocrLang}
                onChange={(e) => setOcrLang(e.target.value)}
                className="rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-950"
                aria-label="OCR Language"
              >
                <option value="eng">English (eng)</option>
                <option value="hin">Hindi (hin)</option>
                <option value="eng+hin">English + Hindi</option>
              </select>
            </div>

            <button
              onClick={handleExtract}
              disabled={processing.active || docs.length === 0}
              className="dg-btn inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-4 py-2 font-medium text-white hover:bg-[#14532D] disabled:opacity-50"
            >
              {processing.active ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Extract {docs.length > 0 ? `(${docs.length})` : ''}
            </button>
          </div>
        </div>
      </div>

      {/* Empty/Ready Hint */}
      {rows.length > 0 && !processing.active && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-[#F0FDF4] px-4 py-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
          <span className="flex items-center gap-2 font-medium text-[#166534] dark:text-emerald-300">
            <FileText className="h-4 w-4" />
            {rows.length} record(s) ready in Spreadsheet Workspace.
          </span>
          <div className="flex gap-2">
            <button onClick={() => navigate('/spreadsheet')} className="font-semibold text-[#166534] hover:underline dark:text-emerald-400">
              Open Spreadsheet
            </button>
            <button onClick={() => navigate('/exports')} className="font-semibold text-[#166534] hover:underline dark:text-emerald-400">
              Export Center
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
