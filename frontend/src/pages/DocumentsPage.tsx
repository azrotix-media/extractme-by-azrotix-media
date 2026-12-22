import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2, UploadCloud } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import type { DocumentItem } from '../types';

export const DocumentsPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['documents', activeWorkspace?.id, search],
    queryFn: () => api.listDocuments(activeWorkspace!.id, search),
    enabled: !!activeWorkspace?.id,
  });

  const handleDelete = async (docId: string) => {
    if (!activeWorkspace) return;
    await api.deleteDocument(activeWorkspace.id, docId);
    qc.invalidateQueries({ queryKey: ['documents', activeWorkspace.id] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Documents</h1>
          <p className="text-xs text-[#71717A] dark:text-zinc-400">
            Manage uploaded PDFs, scans, images, and Word documents in this workspace.
          </p>
        </div>
        <Link
          to="/app/new-extraction"
          className="inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
        >
          <UploadCloud className="h-4 w-4" />
          Upload Documents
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
          <thead className="border-b border-[#E4E4E7] bg-[#F8F9FB] text-[#71717A] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            <tr>
              <th className="px-4 py-2.5 font-medium">Filename</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium">Category</th>
              <th className="px-4 py-2.5 font-medium">Pages</th>
              <th className="px-4 py-2.5 font-medium">Size</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E4E7] dark:divide-zinc-800">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-[#71717A]">Loading documents...</td>
              </tr>
            ) : !data?.documents?.length ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#71717A]">
                  No documents found. Upload files via New Extraction.
                </td>
              </tr>
            ) : (
              data.documents.map((d: DocumentItem) => (
                <tr key={d.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="px-4 py-2.5 font-medium">
                    {d.original_filename}
                    {d.is_duplicate && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">Duplicate</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 uppercase">{d.file_extension}</td>
                  <td className="px-4 py-2.5 capitalize">{(d.document_category || 'general').replace('_', ' ')}</td>
                  <td className="px-4 py-2.5">{d.page_count}</td>
                  <td className="px-4 py-2.5">{(d.file_size_bytes / 1024).toFixed(1)} KB</td>
                  <td className="px-4 py-2.5 capitalize">{d.status}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => handleDelete(d.id)}
                      className="text-[#71717A] hover:text-[#DC2626]"
                      title="Permanently delete document"
                    >
                      <Trash2 className="h-4 w-4 inline" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
