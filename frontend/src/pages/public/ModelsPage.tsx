import React, { useRef, useState } from 'react';
import { Cpu, Download, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { useBrowserSession } from '../../context/BrowserSessionContext';
import { useToast } from '../../components/Toast';

interface RecommendedModel {
  name: string;
  size: string;
  requirements: string;
  license: string;
  notes: string;
}

const RECOMMENDED_MODELS: RecommendedModel[] = [
  {
    name: 'qwen2.5:1.5b',
    size: '~1.0 GB',
    requirements: '4 GB RAM or 2+ GB VRAM (CPU or RTX 3050)',
    license: 'Apache-2.0 (verify upstream)',
    notes: 'Fastest structured JSON extraction on limited hardware.',
  },
  {
    name: 'qwen2.5:3b',
    size: '~1.9 GB',
    requirements: '6 GB RAM or 4 GB VRAM (RTX 3050)',
    license: 'Qwen Research / Apache-2.0 (check upstream terms)',
    notes: 'Higher accuracy for complex multi-field forms.',
  },
  {
    name: 'llama3.2:3b',
    size: '~2.0 GB',
    requirements: '6 GB RAM or 4 GB VRAM',
    license: 'Llama 3.2 Community License',
    notes: 'Alternative general-purpose local extraction model.',
  },
];

export const ModelsPage: React.FC = () => {
  const { ollamaUrl, setOllamaUrl, ollamaModel, setOllamaModel, capabilities, refreshCapabilities } = useBrowserSession();
  const { notify } = useToast();

  const [pulling, setPulling] = useState<string | null>(null);
  const [pullPct, setPullPct] = useState(0);
  const [pullStatus, setPullStatus] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const installedSet = new Set(capabilities?.ollamaModels || []);

  const pullModel = async (modelName: string) => {
    if (!capabilities?.ollamaAvailable) {
      notify('warning', 'Ollama daemon not reachable', `Start Ollama locally at ${ollamaUrl} first.`);
      return;
    }
    setPulling(modelName);
    setPullPct(0);
    setPullStatus('Connecting to local Ollama...');
    abortRef.current = new AbortController();

    try {
      const resp = await fetch(`${ollamaUrl.replace(/\/$/, '')}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: modelName, stream: true }),
        signal: abortRef.current.signal,
      });
      if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = decoder.decode(value, { stream: true }).split('\n').filter(Boolean);
        for (const ln of lines) {
          try {
            const obj = JSON.parse(ln);
            setPullStatus(obj.status || 'Downloading...');
            if (obj.total && obj.completed) {
              setPullPct(Math.round((obj.completed / obj.total) * 100));
            }
          } catch {
            // ignore partial chunk
          }
        }
      }
      await refreshCapabilities();
      setOllamaModel(modelName);
      notify('success', `Model ${modelName} ready`);
    } catch (err: any) {
      if (err.name === 'AbortError') {
        notify('info', `Cancelled download of ${modelName}`);
      } else {
        notify('error', `Failed to pull ${modelName}`, err.message);
      }
    } finally {
      setPulling(null);
    }
  };

  const deleteModel = async (modelName: string) => {
    try {
      const resp = await fetch(`${ollamaUrl.replace(/\/$/, '')}/api/delete`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: modelName }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await refreshCapabilities();
      notify('info', `Deleted ${modelName} from local Ollama`);
    } catch (err: any) {
      notify('error', 'Could not delete model', err.message);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Local AI Model Manager (Optional)</h1>
        <p className="text-xs text-[#71717A] dark:text-zinc-400">
          ExtractMe works without any AI model using OCR and rule-based extraction. Optionally connect a local Ollama instance for natural-language field extraction.
        </p>
      </div>

      <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 text-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#166534]" />
            <span className="font-semibold">
              Local Ollama Status:{' '}
              <span className={capabilities?.ollamaAvailable ? 'text-[#16A34A]' : 'text-[#D97706]'}>
                {capabilities?.ollamaAvailable ? 'Connected' : 'Not Detected'}
              </span>
            </span>
          </div>
          <button
            onClick={refreshCapabilities}
            className="dg-btn inline-flex items-center gap-1 rounded border border-[#E4E4E7] px-2.5 py-1 hover:bg-zinc-50 dark:border-zinc-700"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Re-check
          </button>
        </div>

        <div className="flex flex-wrap gap-3">
          <label className="flex-1 min-w-[220px]">
            <span className="block text-[#71717A] mb-1">Local Ollama Endpoint</span>
            <input
              value={ollamaUrl}
              onChange={(e) => setOllamaUrl(e.target.value)}
              className="w-full rounded border border-[#E4E4E7] px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
            />
          </label>
          <label className="flex-1 min-w-[180px]">
            <span className="block text-[#71717A] mb-1">Active Model</span>
            <input
              value={ollamaModel}
              onChange={(e) => setOllamaModel(e.target.value)}
              className="w-full rounded border border-[#E4E4E7] px-2.5 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
            />
          </label>
        </div>
      </div>

      {pulling && (
        <div className="rounded-lg border border-[#166534]/40 bg-white p-4 text-xs dark:border-emerald-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between font-medium">
            <span>Pulling {pulling}: {pullStatus} ({pullPct}%)</span>
            <button onClick={() => abortRef.current?.abort()} className="inline-flex items-center gap-1 text-[#DC2626]">
              <XCircle className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div className="h-full bg-[#166534] transition-all" style={{ width: `${pullPct}%` }} />
          </div>
        </div>
      )}

      <div className="space-y-3">
        {RECOMMENDED_MODELS.map((m) => {
          const isInstalled = installedSet.has(m.name);
          return (
            <div
              key={m.name}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E4E4E7] bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="space-y-1 max-w-xl">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold">{m.name}</span>
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] dark:bg-zinc-800">{m.size}</span>
                  {isInstalled && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-[#166534]">
                      Installed
                    </span>
                  )}
                </div>
                <div className="text-[#71717A] dark:text-zinc-400">{m.notes}</div>
                <div className="text-[11px] text-[#71717A]">
                  <strong>Hardware:</strong> {m.requirements} · <strong>License:</strong> {m.license}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {isInstalled ? (
                  <>
                    <button
                      onClick={() => {
                        setOllamaModel(m.name);
                        notify('success', `Selected ${m.name}`);
                      }}
                      className="rounded border border-[#166534] px-3 py-1.5 font-medium text-[#166534] dark:text-emerald-400"
                    >
                      {ollamaModel === m.name ? 'Active' : 'Use Model'}
                    </button>
                    <button
                      onClick={() => deleteModel(m.name)}
                      className="rounded border border-[#E4E4E7] p-1.5 text-[#71717A] hover:text-[#DC2626] dark:border-zinc-700"
                      title="Delete model"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => pullModel(m.name)}
                    disabled={!!pulling}
                    className="dg-btn inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-3 py-1.5 font-medium text-white hover:bg-[#14532D] disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" /> Download via Ollama
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
