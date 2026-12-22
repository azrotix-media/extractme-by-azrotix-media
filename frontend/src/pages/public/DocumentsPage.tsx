import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, FileText, Search, Trash2 } from 'lucide-react';
import { useBrowserSession } from '../../context/BrowserSessionContext';
import type { BrowserDocument } from '../../engine/browserExtractor';
import { Dialog } from '../../components/Dialog';

export const DocumentsPage: React.FC = () => {
  const { docs, removeDocument } = useBrowserSession();
  const [search, setSearch] = useState('');
  const [previewDoc, setPreviewDoc] = useState<BrowserDocument | null>(null);

  const filtered = docs.filter((d) => d.filename.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Session Documents</h1>
          <p className="text-xs text-[#71717A] dark:text-zinc-400">
            Documents held in browser memory for this session. Nothing is uploaded to a remote server.
          </p>
        </div>
        <Link
          to="/workspace"
          className="dg-btn rounded-md bg-[#166534] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
        >
          Add Documents
        </Link>
      </div>

      <div className="flex items-center gap-2 rounded-md border border-[#E4E4E7] bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
        <Search className="h-4 w-4 text-[#71717A]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search documents by filename..."
          className="w-full bg-transparent text-xs outline-none"
        />
      </div>

      <div className="overflow-x-auto rounded-lg border border-[#E4E4E7] bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E4E4E7] bg-[#F8F9FB] text-[#71717A] dark:border-zinc-800 dark:bg-zinc-950">
            <tr>
              <th className="px-4 py-2.5 font-medium">Filename</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium">Pages</th>
              <th className="px-4 py-2.5 font-medium">Size</th>
              <th className="px-4 py-2.5 font-medium">SHA-256</th>
              <th className="px-4 py-2.5 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E4E7] dark:divide-zinc-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#71717A]">
                  No documents in current session.
                </td>
              </tr>
            ) : (
              filtered.map((d) => (
                <tr key={d.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="px-4 py-2.5 font-medium flex items-center gap-2">
                    <FileText className="h-3.5 w-3.5 text-[#166534]" />
                    <span>{d.filename}</span>
                    {d.isDuplicate && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">Duplicate</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 uppercase">{d.extension}</td>
                  <td className="px-4 py-2.5">{d.pages.length}</td>
                  <td className="px-4 py-2.5">{(d.sizeBytes / 1024).toFixed(1)} KB</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-[#71717A]">{d.sha256.slice(0, 12)}...</td>
                  <td className="px-4 py-2.5 text-right space-x-2">
                    <button
                      onClick={() => setPreviewDoc(d)}
                      className="inline-flex items-center gap-1 text-[#166534] hover:underline dark:text-emerald-400"
                    >
                      <Eye className="h-3.5 w-3.5" /> Preview
                    </button>
                    <button
                      onClick={() => removeDocument(d.id)}
                      className="text-[#71717A] hover:text-[#DC2626]"
                      aria-label="Delete document"
                    >
                      <Trash2 className="h-3.5 w-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Document Preview Dialog */}
      <Dialog
        open={!!previewDoc}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.filename || 'Document Preview'}
        maxWidth="max-w-2xl"
      >
        {previewDoc && (
          <div className="space-y-4">
            {previewDoc.pages.map((p) => (
              <div key={p.pageNumber} className="space-y-2 rounded border border-[#E4E4E7] p-3 dark:border-zinc-800">
                <div className="flex justify-between text-[11px] text-[#71717A]">
                  <span>Page {p.pageNumber}</span>
                  <span>Engine: {p.engine} ({p.meanConfidence}%)</span>
                </div>
                {p.previewDataUrl && (
                  <img src={p.previewDataUrl} alt={`Page ${p.pageNumber}`} className="w-full rounded border border-[#E4E4E7] dark:border-zinc-800" />
                )}
                <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded bg-[#F8F9FB] p-2.5 font-mono text-[11px] dark:bg-zinc-950">
                  {p.text || '(No text extracted)'}
                </pre>
              </div>
            ))}
          </div>
        )}
      </Dialog>
    </div>
  );
};
