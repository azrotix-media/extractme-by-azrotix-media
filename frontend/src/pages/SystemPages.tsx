import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Key, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';

export const AnalyticsPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const wsId = activeWorkspace?.id || '';

  const { data } = useQuery({
    queryKey: ['analytics', wsId],
    queryFn: () => api.analytics(wsId),
    enabled: !!wsId,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Reports &amp; Analytics</h1>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-[#71717A]">Mean Heuristic Confidence</div>
          <div className="mt-1 text-2xl font-semibold">
            {data?.average_confidence !== null && data?.average_confidence !== undefined ? `${data.average_confidence}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-[#71717A]">Document Categories</div>
          <div className="mt-1 text-2xl font-semibold">{data?.documents_by_category?.length || 0}</div>
        </div>
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-[#71717A]">Tracked Batches</div>
          <div className="mt-1 text-2xl font-semibold">{data?.recent_batch_throughput?.length || 0}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 text-sm font-semibold">Documents by Category</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.documents_by_category || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#166534" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 text-sm font-semibold">Batch Processing Throughput</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.recent_batch_throughput || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="completed" fill="#16A34A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="failed" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ApiAccessPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const qc = useQueryClient();
  const wsId = activeWorkspace?.id || '';
  const [keyName, setKeyName] = useState('');
  const [newRawKey, setNewRawKey] = useState('');

  const { data } = useQuery({
    queryKey: ['api-keys', wsId],
    queryFn: () => api.listApiKeys(wsId),
    enabled: !!wsId,
  });

  const createKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim() || !wsId) return;
    const res = await api.createApiKey(wsId, keyName.trim());
    setNewRawKey(res.raw_key);
    setKeyName('');
    qc.invalidateQueries({ queryKey: ['api-keys', wsId] });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Developer API Access</h1>
          <p className="text-xs text-[#71717A] dark:text-zinc-400">
            Generate scoped API keys for programmatic document uploads, extraction, and exports.
          </p>
        </div>
        <a
          href="/api/docs"
          target="_blank"
          rel="noreferrer"
          className="rounded-md border border-[#E4E4E7] bg-white px-3.5 py-2 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900"
        >
          OpenAPI / Swagger Docs
        </a>
      </div>

      {newRawKey && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-xs dark:border-emerald-800 dark:bg-emerald-950/40">
          <div className="font-semibold text-[#166534] dark:text-emerald-400">Copy your new API key now (shown once):</div>
          <code className="mt-1 block rounded bg-white p-2 font-mono text-[11px] dark:bg-zinc-950">{newRawKey}</code>
        </div>
      )}

      <div className="rounded-lg border border-[#E4E4E7] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <form onSubmit={createKey} className="flex gap-2">
          <input
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="Key label (e.g. ERP Integration)"
            className="flex-1 rounded-md border border-[#E4E4E7] px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
          />
          <button className="inline-flex items-center gap-1 rounded-md bg-[#166534] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#14532D]">
            <Plus className="h-3.5 w-3.5" /> Create API Key
          </button>
        </form>

        <div className="mt-4 divide-y divide-[#E4E4E7] dark:divide-zinc-800">
          {(data?.api_keys || []).map((k: any) => (
            <div key={k.id} className="flex items-center justify-between py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Key className="h-3.5 w-3.5 text-[#71717A]" />
                <div>
                  <div className="font-medium">{k.name}</div>
                  <div className="font-mono text-[11px] text-[#71717A]">{k.key_prefix}...</div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className={k.is_active ? 'text-[#16A34A]' : 'text-[#71717A]'}>
                  {k.is_active ? 'Active' : 'Revoked'}
                </span>
                {k.is_active && (
                  <button
                    onClick={async () => {
                      await api.revokeApiKey(wsId, k.id);
                      qc.invalidateQueries({ queryKey: ['api-keys', wsId] });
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
  );
};

export const SettingsPage: React.FC = () => {
  const { user, darkMode, toggleDarkMode } = useAuth();
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const updatePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    try {
      await api.changePassword({ current_password: curPw, new_password: newPw });
      setCurPw('');
      setNewPw('');
      setStatusMsg('Password updated successfully.');
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Application Settings</h1>

      <div className="rounded-lg border border-[#E4E4E7] bg-white p-5 space-y-3 text-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="font-semibold text-sm">Profile &amp; Appearance</div>
        <div><span className="text-[#71717A]">Name:</span> {user?.full_name}</div>
        <div><span className="text-[#71717A]">Email:</span> {user?.email}</div>
        <div><span className="text-[#71717A]">Plan Tier:</span> <span className="capitalize">{user?.plan_tier}</span></div>
        <div className="pt-2">
          <button
            onClick={toggleDarkMode}
            className="rounded-md border border-[#E4E4E7] px-3 py-1.5 font-medium dark:border-zinc-700"
          >
            Switch to {darkMode ? 'Light' : 'Dark'} Mode
          </button>
        </div>
      </div>

      <form onSubmit={updatePw} className="rounded-lg border border-[#E4E4E7] bg-white p-5 space-y-3 text-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="font-semibold text-sm">Change Password</div>
        <input
          type="password"
          required
          value={curPw}
          onChange={(e) => setCurPw(e.target.value)}
          placeholder="Current password"
          className="w-full rounded-md border border-[#E4E4E7] px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
        />
        <input
          type="password"
          required
          minLength={8}
          value={newPw}
          onChange={(e) => setNewPw(e.target.value)}
          placeholder="New password (min 8 chars)"
          className="w-full rounded-md border border-[#E4E4E7] px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
        />
        {statusMsg && <div className="text-[#166534] dark:text-emerald-400">{statusMsg}</div>}
        <button className="rounded-md bg-[#166534] px-4 py-2 font-medium text-white hover:bg-[#14532D]">
          Update Password
        </button>
      </form>
    </div>
  );
};

export const AdminPage: React.FC = () => {
  const { data, error } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: api.adminOverview,
    refetchInterval: 5000,
  });

  if (error) {
    return <div className="text-xs text-[#DC2626]">Administrator privileges required.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-[#166534]" />
        <h1 className="text-xl font-semibold tracking-tight">System Administration</h1>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-[#71717A]">Users</div>
          <div className="mt-1 text-xl font-semibold">{data?.counts?.users ?? 0}</div>
        </div>
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-[#71717A]">Workspaces</div>
          <div className="mt-1 text-xl font-semibold">{data?.counts?.workspaces ?? 0}</div>
        </div>
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-[#71717A]">Documents</div>
          <div className="mt-1 text-xl font-semibold">{data?.counts?.documents ?? 0}</div>
        </div>
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-[#71717A]">CPU Usage</div>
          <div className="mt-1 text-xl font-semibold">{data?.system?.cpu_percent ?? 0}%</div>
        </div>
        <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs text-[#71717A]">Memory Usage</div>
          <div className="mt-1 text-xl font-semibold">{data?.system?.memory_percent ?? 0}%</div>
        </div>
      </div>

      <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="font-semibold text-sm mb-2">Engine &amp; Worker Status</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div>Worker: {data?.capabilities?.worker?.running ? 'Running' : 'Stopped'} ({data?.capabilities?.worker?.concurrency} threads)</div>
          <div>Tesseract OCR: {data?.capabilities?.ocr?.tesseract_available ? 'Installed' : 'Not installed'}</div>
          <div>Ollama: {data?.capabilities?.ollama?.available ? `Connected (${data.capabilities.ollama.model})` : 'Unavailable'}</div>
        </div>
      </div>

      <div className="rounded-lg border border-[#E4E4E7] bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="font-semibold text-sm mb-2">Recent Audit Logs</div>
        <div className="max-h-60 overflow-y-auto divide-y divide-[#E4E4E7] dark:divide-zinc-800">
          {(data?.audit_logs || []).map((a: any) => (
            <div key={a.id} className="flex justify-between py-1.5">
              <span className="font-mono">{a.action}</span>
              <span className="text-[#71717A]">{new Date(a.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
