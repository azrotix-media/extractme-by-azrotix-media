import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertCircle, Database, FileCheck, FileText, HardDrive, Plus } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

export const OverviewPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ['overview', activeWorkspace?.id],
    queryFn: () => api.workspaceOverview(activeWorkspace!.id),
    enabled: !!activeWorkspace?.id,
    refetchInterval: 5000,
  });

  if (!activeWorkspace) {
    return <div className="text-sm text-[#71717A]">Select or create a workspace to begin.</div>;
  }

  const stats = data?.stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{activeWorkspace.name} — Overview</h1>
          <p className="text-xs text-[#71717A] dark:text-zinc-400">
            Real-time document processing metrics and recent extraction batches.
          </p>
        </div>
        <Link
          to="/app/new-extraction"
          className="inline-flex items-center gap-2 rounded-md bg-[#166534] px-4 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
        >
          <Plus className="h-4 w-4" />
          New Extraction
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {[
          { label: 'Total Documents', value: stats?.total_documents ?? 0, icon: FileText },
          { label: 'Processed', value: stats?.processed_documents ?? 0, icon: FileCheck },
          { label: 'Extracted Records', value: stats?.extracted_records ?? 0, icon: Database },
          { label: 'Requiring Review', value: stats?.review_required ?? 0, icon: AlertCircle },
          { label: 'Active Jobs', value: stats?.active_jobs ?? 0, icon: Activity },
          { label: 'Storage Used', value: formatBytes(stats?.storage_bytes ?? 0), icon: HardDrive },
        ].map((card) => (
          <div key={card.label} className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between text-xs text-[#71717A] dark:text-zinc-400">
              <span>{card.label}</span>
              <card.icon className="h-4 w-4 text-[#166534] dark:text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold">
              {isLoading ? <span className="inline-block h-6 w-12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" /> : card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Recent Extraction History */}
      <div className="rounded-lg border border-[#E4E4E7] bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-[#E4E4E7] px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Recent Extraction Batches</h2>
          <Link to="/app/batches" className="text-xs font-medium text-[#166534] hover:underline dark:text-emerald-400">
            View all batches
          </Link>
        </div>

        {!data?.recent_batches?.length ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium">No extraction batches yet</p>
            <p className="mt-1 text-xs text-[#71717A] dark:text-zinc-400">
              Upload a batch of PDFs, images, or Word documents to convert them into a structured spreadsheet.
            </p>
            <Link
              to="/app/new-extraction"
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#166534] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#14532D]"
            >
              <Plus className="h-3.5 w-3.5" />
              Start your first extraction
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E4E4E7] bg-[#F8F9FB] text-[#71717A] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Batch Name</th>
                  <th className="px-4 py-2.5 font-medium">Mode</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Progress</th>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] dark:divide-zinc-800">
                {data.recent_batches.map((b: any) => (
                  <tr key={b.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-2.5 font-medium">{b.name}</td>
                    <td className="px-4 py-2.5 capitalize">{b.processing_mode}</td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium capitalize dark:bg-zinc-800">
                        {b.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {b.completed_documents}/{b.total_documents} docs
                      {b.failed_documents > 0 && <span className="ml-2 text-[#DC2626]">({b.failed_documents} failed)</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      <Link
                        to={`/app/spreadsheet/${b.id}`}
                        className="font-medium text-[#166534] hover:underline dark:text-emerald-400"
                      >
                        Open Spreadsheet
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
