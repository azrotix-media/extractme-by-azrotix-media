import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Download, Plus, Trash2, Upload } from 'lucide-react';
import { useBrowserSession, type LocalTemplate } from '../../context/BrowserSessionContext';
import { useToast } from '../../components/Toast';
import { Dialog } from '../../components/Dialog';

export const TemplatesPage: React.FC = () => {
  const { templates, fields, applyTemplate, saveCustomTemplate, deleteCustomTemplate } = useBrowserSession();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [saveOpen, setSaveOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCat, setTplCat] = useState('Custom');
  const [tplDesc, setTplDesc] = useState('');

  const exportJson = (tpl: LocalTemplate) => {
    const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tpl.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('download', `Exported "${tpl.name}" JSON`);
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      saveCustomTemplate(
        parsed.name || 'Imported Template',
        parsed.category || 'Community',
        parsed.description || 'Imported from JSON',
        parsed.fields || []
      );
    } catch {
      notify('error', 'Invalid template JSON file');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Extraction Templates</h1>
          <p className="text-xs text-[#71717A] dark:text-zinc-400">
            Apply built-in schemas or save and share reusable JSON templates without confidential documents.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => setSaveOpen(true)}
            className="dg-btn inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <Plus className="h-3.5 w-3.5" /> Save Current Columns
          </button>
          <label className="dg-btn inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#166534] px-3 py-1.5 font-medium text-white hover:bg-[#14532D]">
            <Upload className="h-3.5 w-3.5" /> Import JSON
            <input type="file" accept=".json" className="hidden" onChange={importJson} />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {templates.map((tpl) => (
          <div key={tpl.id} className="flex flex-col justify-between rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{tpl.name}</h2>
                <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] dark:bg-zinc-800">
                  {tpl.isBuiltin ? 'Built-in' : 'Custom'}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#71717A] dark:text-zinc-400">{tpl.description}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                {tpl.fields.map((f, i) => (
                  <span key={i} className="rounded border border-[#E4E4E7] px-1.5 py-0.5 text-[10px] dark:border-zinc-700">
                    {f.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[#E4E4E7] pt-3 text-xs dark:border-zinc-800">
              <button
                onClick={() => {
                  applyTemplate(tpl);
                  navigate('/workspace');
                }}
                className="inline-flex items-center gap-1 font-medium text-[#166534] hover:underline dark:text-emerald-400"
              >
                <Check className="h-3.5 w-3.5" /> Use in Workspace
              </button>
              <div className="flex items-center gap-2">
                <button onClick={() => exportJson(tpl)} className="text-[#71717A] hover:text-[#18181B]" title="Export JSON">
                  <Download className="h-3.5 w-3.5" />
                </button>
                {!tpl.isBuiltin && (
                  <button onClick={() => deleteCustomTemplate(tpl.id)} className="text-[#71717A] hover:text-[#DC2626]" title="Delete">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <Dialog
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save Current Columns as Template"
        maxWidth="max-w-sm"
        footer={
          <>
            <button onClick={() => setSaveOpen(false)} className="rounded border px-3 py-1.5 text-xs dark:border-zinc-700">Cancel</button>
            <button
              onClick={() => {
                if (!tplName.trim()) return;
                saveCustomTemplate(tplName.trim(), tplCat, tplDesc, fields);
                setTplName('');
                setTplDesc('');
                setSaveOpen(false);
              }}
              className="rounded bg-[#166534] px-3 py-1.5 text-xs font-medium text-white"
            >
              Save Template
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <input
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
            placeholder="Template name"
            className="w-full rounded border border-[#E4E4E7] px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
          />
          <input
            value={tplCat}
            onChange={(e) => setTplCat(e.target.value)}
            placeholder="Category (e.g. Finance, Education)"
            className="w-full rounded border border-[#E4E4E7] px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
          />
          <textarea
            value={tplDesc}
            onChange={(e) => setTplDesc(e.target.value)}
            placeholder="Short description..."
            rows={2}
            className="w-full rounded border border-[#E4E4E7] px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
          />
        </div>
      </Dialog>
    </div>
  );
};
