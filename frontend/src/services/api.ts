const API_BASE = '/api/v1';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });
  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const err = await resp.json();
      detail = err.detail || detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return resp.json();
}

export function uploadFilesWithProgress(
  workspaceId: string,
  files: File[],
  onProgress: (pct: number) => void,
  signal?: AbortSignal
): Promise<{ uploaded_count: number; documents: any[] }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));

    xhr.open('POST', `${API_BASE}/workspaces/${workspaceId}/documents/upload`);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          reject(new Error(err.detail || 'Upload failed'));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    if (signal) {
      signal.addEventListener('abort', () => {
        xhr.abort();
        reject(new Error('Upload cancelled'));
      });
    }
    xhr.send(formData);
  });
}

export const api = {
  // Auth
  register: (data: { email: string; full_name: string; password: string }) =>
    request<{ user: any; default_workspace_id: string }>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  login: (data: { email: string; password: string }) =>
    request<{ user: any }>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  me: () => request<{ user: any }>('/auth/me'),
  onboarding: (data: any) => request<{ user: any }>('/auth/onboarding', { method: 'POST', body: JSON.stringify(data) }),
  changePassword: (data: { current_password: string; new_password: string }) =>
    request<{ ok: boolean }>('/auth/change-password', { method: 'POST', body: JSON.stringify(data) }),

  // System
  capabilities: () => request<any>('/system/capabilities'),

  // Workspaces
  listWorkspaces: () => request<{ workspaces: any[] }>('/workspaces'),
  createWorkspace: (data: { name: string; description?: string }) =>
    request<{ workspace: any }>('/workspaces', { method: 'POST', body: JSON.stringify(data) }),
  workspaceOverview: (wsId: string) => request<any>(`/workspaces/${wsId}/overview`),
  listMembers: (wsId: string) => request<{ members: any[] }>(`/workspaces/${wsId}/members`),
  inviteMember: (wsId: string, data: { email: string; role: string }) =>
    request<any>(`/workspaces/${wsId}/members`, { method: 'POST', body: JSON.stringify(data) }),
  updateMemberRole: (wsId: string, memberId: string, role: string) =>
    request<any>(`/workspaces/${wsId}/members/${memberId}`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  removeMember: (wsId: string, memberId: string) =>
    request<any>(`/workspaces/${wsId}/members/${memberId}`, { method: 'DELETE' }),
  listApiKeys: (wsId: string) => request<{ api_keys: any[] }>(`/workspaces/${wsId}/api-keys`),
  createApiKey: (wsId: string, name: string) =>
    request<any>(`/workspaces/${wsId}/api-keys`, { method: 'POST', body: JSON.stringify({ name }) }),
  revokeApiKey: (wsId: string, keyId: string) =>
    request<any>(`/workspaces/${wsId}/api-keys/${keyId}`, { method: 'DELETE' }),

  // Documents
  listDocuments: (wsId: string, search?: string) =>
    request<{ documents: any[] }>(`/workspaces/${wsId}/documents${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  getDocument: (wsId: string, docId: string) => request<any>(`/workspaces/${wsId}/documents/${docId}`),
  deleteDocument: (wsId: string, docId: string) =>
    request<any>(`/workspaces/${wsId}/documents/${docId}`, { method: 'DELETE' }),

  // Schemas
  listSchemas: (wsId: string) => request<{ schemas: any[] }>(`/workspaces/${wsId}/schemas`),
  createSchema: (wsId: string, data: any) =>
    request<{ schema: any }>(`/workspaces/${wsId}/schemas`, { method: 'POST', body: JSON.stringify(data) }),
  schemaFromNL: (wsId: string, prompt: string, sample_document_ids: string[] = []) =>
    request<any>(`/workspaces/${wsId}/schemas/from-nl`, {
      method: 'POST',
      body: JSON.stringify({ prompt, sample_document_ids }),
    }),
  autoDiscoverSchema: (wsId: string, document_ids: string[]) =>
    request<any>(`/workspaces/${wsId}/schemas/auto-discover`, {
      method: 'POST',
      body: JSON.stringify({ document_ids }),
    }),

  // Batches
  listBatches: (wsId: string) => request<{ batches: any[] }>(`/workspaces/${wsId}/batches`),
  createBatch: (wsId: string, data: any) =>
    request<{ batch: any }>(`/workspaces/${wsId}/batches`, { method: 'POST', body: JSON.stringify(data) }),
  getBatch: (wsId: string, batchId: string) => request<any>(`/workspaces/${wsId}/batches/${batchId}`),
  retryBatch: (wsId: string, batchId: string) =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/retry`, { method: 'POST' }),
  cancelBatch: (wsId: string, batchId: string) =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/cancel`, { method: 'POST' }),

  // Spreadsheet & Export
  getGrid: (wsId: string, batchId: string, sheetName = 'Main') =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/grid?sheet_name=${encodeURIComponent(sheetName)}`),
  editCell: (wsId: string, batchId: string, data: { record_id: string; field_key: string; new_value: string | null; review_status?: string }) =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/cells`, { method: 'PATCH', body: JSON.stringify(data) }),
  addRow: (wsId: string, batchId: string, sheetName = 'Main') =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/rows?sheet_name=${encodeURIComponent(sheetName)}`, { method: 'POST' }),
  deleteRow: (wsId: string, batchId: string, recordId: string) =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/rows/${recordId}`, { method: 'DELETE' }),
  addColumn: (wsId: string, batchId: string, data: { name: string; data_type: string }) =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/columns`, { method: 'POST', body: JSON.stringify(data) }),
  approveRecord: (wsId: string, batchId: string, recordId: string, statusValue = 'approved') =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/records/${recordId}/approve?status_value=${statusValue}`, { method: 'POST' }),
  cleanData: (wsId: string, batchId: string, data: any) =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/clean`, { method: 'POST', body: JSON.stringify(data) }),
  undoRevision: (wsId: string, batchId: string) =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/undo`, { method: 'POST' }),
  exportBatch: (wsId: string, batchId: string, data: any) =>
    request<any>(`/workspaces/${wsId}/batches/${batchId}/export`, { method: 'POST', body: JSON.stringify(data) }),

  // Templates
  listTemplates: (wsId?: string) =>
    request<{ templates: any[] }>(`/templates${wsId ? `?workspace_id=${wsId}` : ''}`),
  createTemplate: (wsId: string, data: any) =>
    request<{ template: any }>(`/templates/workspaces/${wsId}`, { method: 'POST', body: JSON.stringify(data) }),
  duplicateTemplate: (wsId: string, tplId: string) =>
    request<{ template: any }>(`/templates/workspaces/${wsId}/${tplId}/duplicate`, { method: 'POST' }),
  deleteTemplate: (wsId: string, tplId: string) =>
    request<any>(`/templates/workspaces/${wsId}/${tplId}`, { method: 'DELETE' }),

  // Analytics & Admin
  analytics: (wsId: string) => request<any>(`/workspaces/${wsId}/analytics`),
  adminOverview: () => request<any>('/admin/overview'),
};
