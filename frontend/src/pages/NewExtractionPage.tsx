import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  FileUp,
  FolderUp,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  XCircle,
} from 'lucide-react';
import { api, uploadFilesWithProgress } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import type { DocumentItem, SchemaFieldDef } from '../types';

type Mode = 'natural_language' | 'custom_fields' | 'template' | 'auto_discovery';

export const NewExtractionPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const navigate = useNavigate();
  const wsId = activeWorkspace?.id || '';

  const [step, setStep] = useState<number>(1);
  const [selectedDocs, setSelectedDocs] = useState<DocumentItem[]>([]);
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const [mode, setMode] = useState<Mode>('custom_fields');
  const [nlPrompt, setNlPrompt] = useState(
    'Extract student name, registration number, semester, total marks, obtained marks and percentage from every marksheet.'
  );
  const [nlNotice, setNlNotice] = useState('');
  const [generatingSchema, setGeneratingSchema] = useState(false);

  const [schemaName, setSchemaName] = useState('Extraction Schema');
  const [cardinality, setCardinality] = useState<'one_per_document' | 'multiple_per_document'>('one_per_document');
  const [fields, setFields] = useState<SchemaFieldDef[]>([
    { name: 'Vendor Name', key: 'vendor_name', data_type: 'text', is_required: true, alternative_labels: ['Supplier', 'From'] },
    { name: 'Invoice Number', key: 'invoice_number', data_type: 'identifier', is_required: true, alternative_labels: ['Invoice No', 'Inv No'] },
    { name: 'Invoice Date', key: 'invoice_date', data_type: 'date', is_required: false, alternative_labels: ['Date'] },
    { name: 'Total Amount', key: 'total_amount', data_type: 'currency', is_required: true, alternative_labels: ['Grand Total', 'Total Payable'] },
  ]);

  const [processingMode, setProcessingMode] = useState<'fast' | 'balanced' | 'deep'>('balanced');
  const [batchName, setBatchName] = useState(`Batch ${new Date().toISOString().slice(0, 10)}`);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [testBatchId, setTestBatchId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const { data: existingDocsData, refetch: refetchDocs } = useQuery({
    queryKey: ['documents', wsId],
    queryFn: () => api.listDocuments(wsId),
    enabled: !!wsId,
  });

  const { data: templatesData } = useQuery({
    queryKey: ['templates', wsId],
    queryFn: () => api.listTemplates(wsId),
    enabled: !!wsId,
  });

  const { data: testGridData } = useQuery({
    queryKey: ['test-grid', wsId, testBatchId],
    queryFn: () => api.getGrid(wsId, testBatchId!),
    enabled: !!testBatchId && !!wsId,
    refetchInterval: 1500,
  });

  const { data: batchStatusData } = useQuery({
    queryKey: ['batch-status', wsId, activeBatchId],
    queryFn: () => api.getBatch(wsId, activeBatchId!),
    enabled: !!activeBatchId && !!wsId,
    refetchInterval: (q) => {
      const st = q.state.data?.batch?.status;
      return st && ['completed', 'partially_completed', 'failed', 'cancelled'].includes(st) ? false : 1200;
    },
  });

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length || !wsId) return;
    setUploadError('');
    setUploading(true);
    setUploadPct(0);
    abortRef.current = new AbortController();
    try {
      const res = await uploadFilesWithProgress(wsId, Array.from(fileList), setUploadPct, abortRef.current.signal);
      setSelectedDocs((prev) => {
        const ids = new Set(prev.map((d) => d.id));
        return [...prev, ...res.documents.filter((d) => !ids.has(d.id))];
      });
      await refetchDocs();
    } catch (err: any) {
      setUploadError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const toggleExistingDoc = (doc: DocumentItem) => {
    setSelectedDocs((prev) =>
      prev.some((d) => d.id === doc.id) ? prev.filter((d) => d.id !== doc.id) : [...prev, doc]
    );
  };

  const runNLSchema = async () => {
    setGeneratingSchema(true);
    setNlNotice('');
    try {
      const res = await api.schemaFromNL(wsId, nlPrompt, selectedDocs.slice(0, 1).map((d) => d.id));
      if (res.fields?.length) {
        setFields(res.fields);
        setSchemaName('NL Generated Schema');
      }
      if (res.notice) setNlNotice(res.notice);
      setStep(3);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setGeneratingSchema(false);
    }
  };

  const runAutoDiscover = async () => {
    if (!selectedDocs.length) return;
    setGeneratingSchema(true);
    try {
      const res = await api.autoDiscoverSchema(wsId, selectedDocs.slice(0, 3).map((d) => d.id));
      if (res.fields?.length) {
        setFields(res.fields);
        setSchemaName(`Auto-Discovered (${res.detected_category})`);
      }
      setStep(3);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setGeneratingSchema(false);
    }
  };

  const applyTemplate = (tplId: string) => {
    const tpl = templatesData?.templates?.find((t: any) => t.id === tplId);
    if (tpl) {
      setFields(tpl.fields);
      setSchemaName(tpl.name);
      setStep(3);
    }
  };

  const startBatch = async (isTestRun: boolean) => {
    setErrorMsg('');
    try {
      const schemaRes = await api.createSchema(wsId, {
        name: schemaName,
        extraction_mode: mode,
        natural_language_prompt: mode === 'natural_language' ? nlPrompt : undefined,
        record_cardinality: cardinality,
        fields,
      });
      const batchRes = await api.createBatch(wsId, {
        name: isTestRun ? `${batchName} (Test)` : batchName,
        schema_id: schemaRes.schema.id,
        document_ids: selectedDocs.map((d) => d.id),
        processing_mode: processingMode,
        is_test_run: isTestRun,
      });
      if (isTestRun) {
        setTestBatchId(batchRes.batch.id);
        setStep(4);
      } else {
        setActiveBatchId(batchRes.batch.id);
        setStep(5);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to start extraction');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">New Extraction</h1>
        <p className="text-xs text-[#71717A] dark:text-zinc-400">
          Upload documents, define your spreadsheet columns, test on a sample, and run bulk extraction.
        </p>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-5 gap-2">
        {[
          { num: 1, label: '1. Upload' },
          { num: 2, label: '2. Method' },
          { num: 3, label: '3. Schema' },
          { num: 4, label: '4. Test Sample' },
          { num: 5, label: '5. Bulk Process' },
        ].map((s) => (
          <button
            key={s.num}
            onClick={() => setStep(s.num)}
            className={`rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
              step === s.num
                ? 'border-[#166534] bg-[#F0FDF4] text-[#166534] dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-[#E4E4E7] bg-white text-[#71717A] dark:border-zinc-800 dark:bg-zinc-900'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626] dark:border-red-900 dark:bg-red-950/40">
          {errorMsg}
        </div>
      )}

      {/* Step 1: Bulk Upload */}
      {step === 1 && (
        <div className="space-y-4 rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFiles(e.dataTransfer.files);
            }}
            className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#E4E4E7] bg-[#F8F9FB] p-8 text-center dark:border-zinc-700 dark:bg-zinc-950"
          >
            <FileUp className="h-8 w-8 text-[#166534] dark:text-emerald-400" />
            <p className="mt-2 text-sm font-medium">Drag &amp; drop documents or ZIP archives here</p>
            <p className="mt-1 text-xs text-[#71717A] dark:text-zinc-400">
              Supports PDF, JPG, PNG, TIFF, WEBP, DOCX, TXT, and ZIP archives (max 50 MB/file)
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <label className="cursor-pointer rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D]">
                Select Files
                <input type="file" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#E4E4E7] bg-white px-4 py-2 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900">
                <FolderUp className="h-3.5 w-3.5" />
                Select Folder
                <input
                  type="file"
                  multiple
                  {...({ webkitdirectory: '', directory: '' } as any)}
                  className="hidden"
                  onChange={(e) => handleFiles(e.target.files)}
                />
              </label>
            </div>

            {uploading && (
              <div className="mt-4 w-full max-w-sm space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span>Uploading... {uploadPct}%</span>
                  <button
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1 text-[#DC2626] hover:underline"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Cancel
                  </button>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div className="h-full bg-[#166534]" style={{ width: `${uploadPct}%` }} />
                </div>
              </div>
            )}
            {uploadError && <p className="mt-3 text-xs text-[#DC2626]">{uploadError}</p>}
          </div>

          {/* Selected / Existing Workspace Documents */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold">Selected for Extraction ({selectedDocs.length})</span>
              <span className="text-[#71717A]">Click any workspace document below to include/exclude</span>
            </div>
            <div className="max-h-56 overflow-y-auto rounded-md border border-[#E4E4E7] divide-y divide-[#E4E4E7] dark:border-zinc-800 dark:divide-zinc-800">
              {(existingDocsData?.documents || []).map((doc: DocumentItem) => {
                const checked = selectedDocs.some((d) => d.id === doc.id);
                return (
                  <label
                    key={doc.id}
                    className="flex cursor-pointer items-center justify-between px-3 py-2 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  >
                    <div className="flex items-center gap-2.5">
                      <input type="checkbox" checked={checked} onChange={() => toggleExistingDoc(doc)} />
                      <span className="font-medium">{doc.original_filename}</span>
                      <span className="uppercase text-[10px] text-[#71717A]">{doc.file_extension}</span>
                      {doc.is_duplicate && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">Duplicate SHA-256</span>
                      )}
                    </div>
                    <span className="text-[#71717A]">{(doc.file_size_bytes / 1024).toFixed(1)} KB</span>
                  </label>
                );
              })}
              {!existingDocsData?.documents?.length && (
                <div className="p-4 text-center text-xs text-[#71717A]">No documents uploaded in this workspace yet.</div>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              disabled={selectedDocs.length === 0}
              onClick={() => setStep(2)}
              className="rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D] disabled:opacity-50"
            >
              Continue to Extraction Method
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Select Extraction Method */}
      {step === 2 && (
        <div className="space-y-4 rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-semibold">Choose how to define your spreadsheet columns</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              { id: 'natural_language' as Mode, title: 'Natural-language mode', desc: 'Describe the columns you want in plain English.' },
              { id: 'custom_fields' as Mode, title: 'Custom fields mode', desc: 'Manually define columns, data types, and alternative labels.' },
              { id: 'template' as Mode, title: 'Template mode', desc: 'Start from a saved or built-in industry template.' },
              { id: 'auto_discovery' as Mode, title: 'Automatic discovery mode', desc: 'Inspect sample documents and propose candidate fields.' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`rounded-lg border p-4 text-left transition-colors ${
                  mode === m.id
                    ? 'border-[#166534] bg-[#F0FDF4] dark:border-emerald-600 dark:bg-emerald-950/40'
                    : 'border-[#E4E4E7] hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/40'
                }`}
              >
                <div className="text-xs font-semibold">{m.title}</div>
                <div className="mt-1 text-xs text-[#71717A] dark:text-zinc-400">{m.desc}</div>
              </button>
            ))}
          </div>

          {mode === 'natural_language' && (
            <div className="space-y-3 rounded-md border border-[#E4E4E7] bg-[#F8F9FB] p-4 dark:border-zinc-800 dark:bg-zinc-950">
              <label className="block text-xs font-medium">Describe what to extract:</label>
              <textarea
                rows={3}
                value={nlPrompt}
                onChange={(e) => setNlPrompt(e.target.value)}
                className="w-full rounded-md border border-[#E4E4E7] bg-white p-2.5 text-xs outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-900"
              />
              <button
                onClick={runNLSchema}
                disabled={generatingSchema}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
              >
                {generatingSchema ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Generate Schema
              </button>
            </div>
          )}

          {mode === 'template' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(templatesData?.templates || []).map((tpl: any) => (
                <button
                  key={tpl.id}
                  onClick={() => applyTemplate(tpl.id)}
                  className="flex items-center justify-between rounded-md border border-[#E4E4E7] p-3 text-left text-xs hover:border-[#166534] dark:border-zinc-800"
                >
                  <div>
                    <div className="font-semibold">{tpl.name}</div>
                    <div className="text-[11px] text-[#71717A]">{tpl.fields.length} fields · {tpl.category}</div>
                  </div>
                  <span className="text-[#166534] font-medium">Use</span>
                </button>
              ))}
            </div>
          )}

          {mode === 'auto_discovery' && (
            <div className="rounded-md border border-[#E4E4E7] bg-[#F8F9FB] p-4 dark:border-zinc-800 dark:bg-zinc-950">
              <p className="text-xs text-[#71717A]">
                ExtractMe will inspect up to 3 selected documents and suggest detected key-value fields.
              </p>
              <button
                onClick={runAutoDiscover}
                disabled={generatingSchema}
                className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
              >
                {generatingSchema ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                Discover Fields
              </button>
            </div>
          )}

          {mode === 'custom_fields' && (
            <div className="flex justify-end">
              <button
                onClick={() => setStep(3)}
                className="rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
              >
                Configure Custom Columns
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Schema Confirmation */}
      {step === 3 && (
        <div className="space-y-4 rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          {nlNotice && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
              {nlNotice}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium">Schema Name</label>
              <input
                value={schemaName}
                onChange={(e) => setSchemaName(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Record Cardinality</label>
              <select
                value={cardinality}
                onChange={(e) => setCardinality(e.target.value as any)}
                className="mt-1 w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="one_per_document">One row per document</option>
                <option value="multiple_per_document">Multiple rows (extract tables/line items)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Processing Mode</label>
              <select
                value={processingMode}
                onChange={(e) => setProcessingMode(e.target.value as any)}
                className="mt-1 w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="fast">Fast (Direct text + rules)</option>
                <option value="balanced">Balanced (OCR + rules + selective AI)</option>
                <option value="deep">Deep (OpenCV denoise + full local AI)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Spreadsheet Columns ({fields.length})</span>
              <button
                onClick={() =>
                  setFields((prev) => [
                    ...prev,
                    { name: 'New Field', data_type: 'text', is_required: false, alternative_labels: [] },
                  ])
                }
                className="inline-flex items-center gap-1 rounded border border-[#E4E4E7] px-2.5 py-1 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add Column
              </button>
            </div>

            <div className="space-y-2">
              {fields.map((f, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 items-center gap-2 rounded-md border border-[#E4E4E7] bg-[#F8F9FB] p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <input
                    value={f.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFields((prev) => prev.map((item, i) => (i === idx ? { ...item, name: val, key: undefined } : item)));
                    }}
                    placeholder="Field Name"
                    className="col-span-3 rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                  />
                  <select
                    value={f.data_type}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setFields((prev) => prev.map((item, i) => (i === idx ? { ...item, data_type: val } : item)));
                    }}
                    className="col-span-2 rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    {['text', 'integer', 'decimal', 'currency', 'date', 'email', 'phone', 'percentage', 'boolean', 'list', 'identifier'].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <input
                    value={(f.alternative_labels || []).join(', ')}
                    onChange={(e) => {
                      const arr = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                      setFields((prev) => prev.map((item, i) => (i === idx ? { ...item, alternative_labels: arr } : item)));
                    }}
                    placeholder="Alt labels (comma separated)"
                    className="col-span-4 rounded border border-[#E4E4E7] bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                  />
                  <label className="col-span-2 flex items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={f.is_required}
                      onChange={(e) => {
                        const chk = e.target.checked;
                        setFields((prev) => prev.map((item, i) => (i === idx ? { ...item, is_required: chk } : item)));
                      }}
                    />
                    Required
                  </label>
                  <button
                    onClick={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex justify-end text-[#71717A] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div>
              <label className="mr-2 text-xs font-medium">Batch Name:</label>
              <input
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                className="rounded border border-[#E4E4E7] px-2.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => startBatch(true)}
                className="rounded-md border border-[#E4E4E7] px-4 py-2 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700"
              >
                Test on Sample (3 docs)
              </button>
              <button
                onClick={() => startBatch(false)}
                className="rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
              >
                Run Full Batch ({selectedDocs.length} docs)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Test Extraction Preview */}
      {step === 4 && (
        <div className="space-y-4 rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Sample Test Extraction</h2>
            <div className="flex gap-2">
              <button
                onClick={() => setStep(3)}
                className="rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs font-medium dark:border-zinc-700"
              >
                Refine Schema
              </button>
              <button
                onClick={() => startBatch(false)}
                className="rounded-md bg-[#166534] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#14532D]"
              >
                Approve &amp; Run Full Batch
              </button>
            </div>
          </div>

          {!testGridData?.rows?.length ? (
            <div className="flex items-center gap-2 py-8 text-xs text-[#71717A]">
              <Loader2 className="h-4 w-4 animate-spin" /> Processing sample documents...
            </div>
          ) : (
            <div className="overflow-x-auto rounded border border-[#E4E4E7] dark:border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E4E4E7] bg-[#F8F9FB] dark:border-zinc-800 dark:bg-zinc-950">
                  <tr>
                    <th className="px-3 py-2">Source File</th>
                    {testGridData.columns.map((c: any) => (
                      <th key={c.key} className="px-3 py-2">{c.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7] dark:divide-zinc-800">
                  {testGridData.rows.map((r: any) => (
                    <tr key={r._record_id}>
                      <td className="px-3 py-2 font-mono text-[11px]">{r._source_filename}</td>
                      {testGridData.columns.map((c: any) => (
                        <td key={c.key} className="px-3 py-2">
                          {r[c.key] ?? <span className="italic text-[#71717A]">null</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Step 5: Bulk Processing Progress */}
      {step === 5 && batchStatusData?.batch && (
        <div className="space-y-4 rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">{batchStatusData.batch.name}</h2>
              <p className="text-xs text-[#71717A] capitalize">Status: {batchStatusData.batch.status.replace('_', ' ')}</p>
            </div>
            {['completed', 'partially_completed'].includes(batchStatusData.batch.status) && (
              <button
                onClick={() => navigate(`/app/spreadsheet/${batchStatusData.batch.id}`)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
              >
                <CheckCircle2 className="h-4 w-4" />
                Open Spreadsheet Workspace
              </button>
            )}
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full bg-[#166534] transition-all"
              style={{
                width: `${Math.round(
                  ((batchStatusData.batch.completed_documents + batchStatusData.batch.failed_documents) /
                    Math.max(1, batchStatusData.batch.total_documents)) *
                    100
                )}%`,
              }}
            />
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded border border-[#E4E4E7] p-3 dark:border-zinc-800">
              Completed: <span className="font-semibold text-[#16A34A]">{batchStatusData.batch.completed_documents}</span>
            </div>
            <div className="rounded border border-[#E4E4E7] p-3 dark:border-zinc-800">
              Failed: <span className="font-semibold text-[#DC2626]">{batchStatusData.batch.failed_documents}</span>
            </div>
            <div className="rounded border border-[#E4E4E7] p-3 dark:border-zinc-800">
              Needs Review: <span className="font-semibold text-[#D97706]">{batchStatusData.batch.review_required_documents}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
