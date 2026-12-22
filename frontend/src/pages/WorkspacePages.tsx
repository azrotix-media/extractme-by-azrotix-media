import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, Plus, RefreshCw, Trash2, UserPlus, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';

export const WorkspacesPage: React.FC = () => {
  const { workspaces, activeWorkspace, setActiveWorkspace, refreshWorkspaces } = useAuth();
  const qc = useQueryClient();
  const [newName, setNewName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('editor');
  const [msg, setMsg] = useState('');

  const { data: membersData } = useQuery({
    queryKey: ['members', activeWorkspace?.id],
    queryFn: () => api.listMembers(activeWorkspace!.id),
    enabled: !!activeWorkspace?.id,
  });

  const createWs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const res = await api.createWorkspace({ name: newName.trim() });
    setNewName('');
    await refreshWorkspaces();
    setActiveWorkspace(res.workspace);
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !inviteEmail.trim()) return;
    setMsg('');
    try {
      await api.inviteMember(activeWorkspace.id, { email: inviteEmail.trim(), role: inviteRole });
      setInviteEmail('');
      qc.invalidateQueries({ queryKey: ['members', activeWorkspace.id] });
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Workspaces &amp; Team</h1>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-semibold">Your Workspaces</h2>
          <form onSubmit={createWs} className="mt-3 flex gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New workspace name..."
              className="flex-1 rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
            <button className="inline-flex items-center gap-1 rounded-md bg-[#166534] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#14532D]">
              <Plus className="h-3.5 w-3.5" /> Create
            </button>
          </form>
          <div className="mt-4 divide-y divide-[#E4E4E7] dark:divide-zinc-800">
            {workspaces.map((ws) => (
              <div key={ws.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <div className="font-medium">{ws.name}</div>
                  <div className="text-[11px] text-[#71717A]">
                    Role: {ws.role} · {ws.document_count ?? 0} docs · {ws.batch_count ?? 0} batches
                  </div>
                </div>
                <button
                  onClick={() => setActiveWorkspace(ws)}
                  className={`rounded px-2.5 py-1 font-medium ${
                    activeWorkspace?.id === ws.id
                      ? 'bg-[#F0FDF4] text-[#166534] dark:bg-emerald-950 dark:text-emerald-400'
                      : 'border border-[#E4E4E7] hover:bg-zinc-50 dark:border-zinc-700'
                  }`}
                >
                  {activeWorkspace?.id === ws.id ? 'Active' : 'Switch'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-semibold">Team Members ({activeWorkspace?.name})</h2>
          <form onSubmit={invite} className="mt-3 flex flex-wrap gap-2">
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="Registered user email..."
              className="flex-1 rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              className="rounded-md border border-[#E4E4E7] px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option value="administrator">Administrator</option>
              <option value="editor">Editor</option>
              <option value="reviewer">Reviewer</option>
              <option value="viewer">Viewer</option>
            </select>
            <button className="inline-flex items-center gap-1 rounded-md bg-[#166534] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#14532D]">
              <UserPlus className="h-3.5 w-3.5" /> Invite
            </button>
          </form>
          {msg && <p className="mt-2 text-xs text-[#DC2626]">{msg}</p>}

          <div className="mt-4 divide-y divide-[#E4E4E7] dark:divide-zinc-800">
            {(membersData?.members || []).map((m: any) => (
              <div key={m.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <div className="font-medium">{m.full_name}</div>
                  <div className="text-[11px] text-[#71717A]">{m.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] capitalize dark:bg-zinc-800">{m.role}</span>
                  {m.role !== 'owner' && (
                    <button
                      onClick={async () => {
                        await api.removeMember(activeWorkspace!.id, m.id);
                        qc.invalidateQueries({ queryKey: ['members', activeWorkspace!.id] });
                      }}
                      className="text-[#71717A] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const TemplatesPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const qc = useQueryClient();
  const wsId = activeWorkspace?.id || '';

  const { data } = useQuery({
    queryKey: ['templates', wsId],
    queryFn: () => api.listTemplates(wsId),
    enabled: !!wsId,
  });

  const exportJson = (tpl: any) => {
    const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tpl.name.toLowerCase().replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !wsId) return;
    const text = await file.text();
    const parsed = JSON.parse(text);
    await api.createTemplate(wsId, {
      name: parsed.name || 'Imported Template',
      category: parsed.category || 'general_document',
      description: parsed.description || '',
      fields: parsed.fields || [],
    });
    qc.invalidateQueries({ queryKey: ['templates', wsId] });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Extraction Templates</h1>
          <p className="text-xs text-[#71717A] dark:text-zinc-400">
            Reusable schemas for invoices, marksheets, resumes, receipts, and custom workflows.
          </p>
        </div>
        <label className="cursor-pointer rounded-md border border-[#E4E4E7] bg-white px-3.5 py-2 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900">
          Import JSON
          <input type="file" accept=".json" className="hidden" onChange={importJson} />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(data?.templates || []).map((tpl: any) => (
          <div key={tpl.id} className="flex flex-col justify-between rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{tpl.name}</span>
                <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] capitalize dark:bg-zinc-800">
                  {tpl.is_system ? 'Built-in' : 'Workspace'}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[#71717A] dark:text-zinc-400">{tpl.description}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                {tpl.fields.slice(0, 6).map((f: any) => (
                  <span key={f.key} className="rounded border border-[#E4E4E7] px-1.5 py-0.5 text-[10px] dark:border-zinc-700">
                    {f.name}
                  </span>
                ))}
              </div>
            </div>
            <div className="mt-4 flex items-center justify-end gap-2 border-t border-[#E4E4E7] pt-3 text-xs dark:border-zinc-800">
              <button
                onClick={() => exportJson(tpl)}
                className="inline-flex items-center gap-1 text-[#71717A] hover:text-[#18181B] dark:hover:text-white"
              >
                <Download className="h-3.5 w-3.5" /> JSON
              </button>
              <button
                onClick={async () => {
                  await api.duplicateTemplate(wsId, tpl.id);
                  qc.invalidateQueries({ queryKey: ['templates', wsId] });
                }}
                className="inline-flex items-center gap-1 text-[#166534] hover:underline dark:text-emerald-400"
              >
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </button>
              {!tpl.is_system && (
                <button
                  onClick={async () => {
                    await api.deleteTemplate(wsId, tpl.id);
                    qc.invalidateQueries({ queryKey: ['templates', wsId] });
                  }}
                  className="text-[#71717A] hover:text-[#DC2626]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const BatchHistoryPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const qc = useQueryClient();
  const wsId = activeWorkspace?.id || '';

  const { data } = useQuery({
    queryKey: ['batches', wsId],
    queryFn: () => api.listBatches(wsId),
    enabled: !!wsId,
    refetchInterval: 4000,
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Batch Processing History</h1>
      <div className="overflow-x-auto rounded-lg border border-[#E4E4E7] bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E4E4E7] bg-[#F8F9FB] text-[#71717A] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            <tr>
              <th className="px-4 py-2.5 font-medium">Batch Name</th>
              <th className="px-4 py-2.5 font-medium">Mode</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium">Progress</th>
              <th className="px-4 py-2.5 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E4E7] dark:divide-zinc-800">
            {(data?.batches || []).map((b: any) => (
              <tr key={b.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                <td className="px-4 py-2.5 font-medium">{b.name}</td>
                <td className="px-4 py-2.5 capitalize">{b.processing_mode}</td>
                <td className="px-4 py-2.5 capitalize">{b.status.replace('_', ' ')}</td>
                <td className="px-4 py-2.5">
                  {b.completed_documents}/{b.total_documents} completed
                  {b.failed_documents > 0 && <span className="ml-2 text-[#DC2626]">({b.failed_documents} failed)</span>}
                </td>
                <td className="px-4 py-2.5 text-right space-x-3">
                  {b.failed_documents > 0 && (
                    <button
                      onClick={async () => {
                        await api.retryBatch(wsId, b.id);
                        qc.invalidateQueries({ queryKey: ['batches', wsId] });
                      }}
                      className="inline-flex items-center gap-1 text-[#D97706] hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry Failed
                    </button>
                  )}
                  {['queued', 'processing'].includes(b.status) && (
                    <button
                      onClick={async () => {
                        await api.cancelBatch(wsId, b.id);
                        qc.invalidateQueries({ queryKey: ['batches', wsId] });
                      }}
                      className="inline-flex items-center gap-1 text-[#DC2626] hover:underline"
                    >
                      <XCircle className="h-3 w-3" /> Cancel
                    </button>
                  )}
                  <Link
                    to={`/app/spreadsheet/${b.id}`}
                    className="font-medium text-[#166534] hover:underline dark:text-emerald-400"
                  >
                    Open Grid
                  </Link>
                </td>
              </tr>
            ))}
            {!data?.batches?.length && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-[#71717A]">No extraction batches yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ReviewQueuePage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const wsId = activeWorkspace?.id || '';
  const { data } = useQuery({
    queryKey: ['batches', wsId],
    queryFn: () => api.listBatches(wsId),
    enabled: !!wsId,
  });

  const needsReview = (data?.batches || []).filter((b: any) => b.review_required_documents > 0);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Review Queue</h1>
      <p className="text-xs text-[#71717A] dark:text-zinc-400">
        Batches containing records with low confidence or missing required fields.
      </p>
      <div className="rounded-lg border border-[#E4E4E7] bg-white divide-y divide-[#E4E4E7] dark:border-zinc-800 dark:bg-zinc-900 dark:divide-zinc-800">
        {needsReview.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#71717A]">No records currently flagged for manual review.</div>
        ) : (
          needsReview.map((b: any) => (
            <div key={b.id} className="flex items-center justify-between p-4 text-xs">
              <div>
                <div className="font-semibold">{b.name}</div>
                <div className="text-[#D97706]">{b.review_required_documents} record(s) require review</div>
              </div>
              <Link
                to={`/app/spreadsheet/${b.id}`}
                className="rounded-md bg-[#166534] px-3 py-1.5 font-medium text-white hover:bg-[#14532D]"
              >
                Review in Spreadsheet
              </Link>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
