const API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000')
  .trim()
  .replace(/\/+$/, '');

export class ApiHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiHttpError';
  }
}

export type DemoWakeupInfo = {
  attempt: number;
  maxAttempts: number;
  delayMs: number;
};

export function isTransientServerWakeupError(err: unknown): boolean {
  if (err instanceof ApiHttpError) {
    return err.status === 502 || err.status === 503 || err.status === 504;
  }
  if (err instanceof Error) {
    return /failed to fetch|networkerror|load failed|aborted|timeout|503|502|504/i.test(
      err.message,
    );
  }
  return false;
}

export type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  organizationId: string;
  departmentId?: string;
};

export type RegisterWorkspacePayload = {
  organizationName: string;
  organizationSlug: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  departmentName: string;
  departmentCode: string;
  includeSampleData?: boolean;
};

export type StarterAccount = {
  role: string;
  name: string;
  email: string;
};

export type RegisterWorkspaceResponse = {
  accessToken: string;
  user: User;
  organization: { id: string; name: string; slug: string };
  department: { id: string; name: string; code: string };
  starterAccounts?: StarterAccount[];
};

export type BatchAuditJobResponse = {
  jobId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  mode: 'bullmq-redis' | 'in-process';
  progress: number;
  processedCount: number;
  totalCount: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  error: string | null;
  summary: {
    auditedInvoiceCount: number;
    matchedCount: number;
    flaggedAnomalyCount: number;
    preventedOverbillingCents: number;
  } | null;
};

export type AuditCopilotResponse = {
  invoiceId: string;
  invoiceNumber: string;
  answer: string;
  keyFacts: string[];
  suggestedNextAction: string;
  citations: string[];
  engine: string;
  attemptedModels: string[];
  fallbackUsed: boolean;
  guarded: boolean;
  generatedAt: string;
};

let accessToken: string | null = null;
export const tokenStore = {
  get: () => accessToken,
  set: (token: string | null) => {
    accessToken = token;
  },
};

function createRequestId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `pf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function extractErrorMessage(body: any, fallback: string): string {
  if (!body) return fallback;
  if (Array.isArray(body.message)) {
    const joined = body.message.filter(Boolean).join('. ');
    return joined || fallback;
  }
  if (typeof body.message === 'string' && body.message.trim()) {
    return body.message;
  }
  return fallback;
}

const SKIP_REFRESH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/refresh',
  '/api/auth/register',
  '/api/demo/start',
  '/api/setup/status',
]);

async function refreshAccessToken(requestId: string): Promise<string | null> {
  const refreshed = await fetch(`${API}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'x-request-id': requestId },
    credentials: 'include',
  });
  if (!refreshed.ok) return null;
  const data = await refreshed.json();
  tokenStore.set(data.accessToken);
  return data.accessToken ?? null;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  retried = false,
  timeoutMs?: number,
): Promise<T> {
  const requestId = createRequestId();
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('x-request-id', requestId);
  const token = tokenStore.get();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let signal = init.signal;
  if (!signal && timeoutMs && typeof AbortController !== 'undefined') {
    controller = new AbortController();
    signal = controller.signal;
    timer = setTimeout(() => controller?.abort(), timeoutMs);
  }

  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      ...(signal ? { signal } : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (res.status === 401 && !retried && !SKIP_REFRESH_PATHS.has(path)) {
    const nextToken = await refreshAccessToken(requestId);
    if (nextToken) {
      return request<T>(path, init, true, timeoutMs);
    }
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiHttpError(
      extractErrorMessage(body, `Request failed (${res.status})`),
      res.status,
    );
  }
  return res.json();
}

async function uploadMultipart<T>(path: string, file: File): Promise<T> {
  const requestId = createRequestId();
  const form = new FormData();
  form.append('file', file);
  const makeHeaders = (token: string | null) => {
    const headers = new Headers();
    headers.set('x-request-id', requestId);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  };
  let res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: makeHeaders(tokenStore.get()),
    body: form,
    credentials: 'include',
  });
  if (res.status === 401) {
    const nextToken = await refreshAccessToken(requestId);
    if (nextToken) {
      res = await fetch(`${API}${path}`, {
        method: 'POST',
        headers: makeHeaders(nextToken),
        body: form,
        credentials: 'include',
      });
    }
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(extractErrorMessage(body, `Upload failed (${res.status})`));
  }
  return res.json();
}

export const api = {
  login: (body: {
    email: string;
    password: string;
    organizationSlug?: string;
  }) =>
    request<{ accessToken: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  registerWorkspace: (body: RegisterWorkspacePayload) =>
    request<RegisterWorkspaceResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  refresh: () =>
    request<{ accessToken: string; user: User }>('/api/auth/refresh', {
      method: 'POST',
    }),
  logout: () =>
    request<{ success: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () => request<any>('/api/auth/me'),
  setupStatus: () =>
    request<{ initialized: boolean; registrationEnabled: boolean }>(
      '/api/setup/status',
    ),
  initializeSetup: (body: RegisterWorkspacePayload) =>
    request<any>('/api/setup/initialize', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  readiness: () => request<any>('/health/ready'),

  organization: () => request<any>('/api/organization'),
  renameOrganization: (name: string) =>
    request<any>('/api/organization', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  attachments: (entityType: string, entityId: string) =>
    request<any[]>(
      `/api/attachments?${new URLSearchParams({ entityType, entityId })}`,
    ),
  uploadAttachment: (entityType: string, entityId: string, file: File) =>
    uploadMultipart<any>(
      `/api/attachments?${new URLSearchParams({ entityType, entityId })}`,
      file,
    ),
  downloadAttachment: async (id: string) => {
    const requestId = createRequestId();
    const headers = new Headers({ 'x-request-id': requestId });
    const token = tokenStore.get();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    let res = await fetch(
      `${API}/api/attachments/${encodeURIComponent(id)}/download`,
      {
        headers,
        credentials: 'include',
      },
    );
    if (res.status === 401) {
      const nextToken = await refreshAccessToken(requestId);
      if (nextToken) {
        headers.set('Authorization', `Bearer ${nextToken}`);
        res = await fetch(
          `${API}/api/attachments/${encodeURIComponent(id)}/download`,
          {
            headers,
            credentials: 'include',
          },
        );
      }
    }
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const contentType = res.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      window.open(data.url, '_blank', 'noopener,noreferrer');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
  dashboard: () => request<any>('/api/dashboard'),
  requests: (status?: string) =>
    request<any[]>(
      `/api/purchase-requests${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),
  request: (id: string) =>
    request<any>(`/api/purchase-requests/${encodeURIComponent(id)}`),
  createRequest: (body: any) =>
    request<any>('/api/purchase-requests', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  submitRequest: (id: string) =>
    request<any>(`/api/purchase-requests/${encodeURIComponent(id)}/submit`, {
      method: 'POST',
    }),
  decideRequest: (id: string, body: any) =>
    request<any>(`/api/purchase-requests/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  cancelRequest: (id: string) =>
    request<any>(`/api/purchase-requests/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    }),
  vendors: (q?: string) =>
    request<any[]>(`/api/vendors${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createVendor: (body: any) =>
    request<any>('/api/vendors', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createBudget: (body: any) =>
    request<any>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createDepartment: (body: any) =>
    request<any>('/api/organization/departments', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createUser: (body: any) =>
    request<any>('/api/organization/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateUser: (id: string, body: any) =>
    request<any>(`/api/organization/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  rfqs: () => request<any[]>('/api/rfqs'),
  createRfq: (body: any) =>
    request<any>('/api/rfqs', { method: 'POST', body: JSON.stringify(body) }),
  inviteVendors: (rfqId: string, vendorIds: string[]) =>
    request<any>(`/api/rfqs/${encodeURIComponent(rfqId)}/invitations`, {
      method: 'POST',
      body: JSON.stringify({ vendorIds }),
    }),
  createQuote: (rfqId: string, body: any) =>
    request<any>(`/api/rfqs/${encodeURIComponent(rfqId)}/quotes`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  selectQuote: (rfqId: string, quoteId: string, body: any = {}) =>
    request<any>(
      `/api/rfqs/${encodeURIComponent(rfqId)}/select/${encodeURIComponent(quoteId)}`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),
  orders: () => request<any[]>('/api/purchase-orders'),
  order: (id: string) =>
    request<any>(`/api/purchase-orders/${encodeURIComponent(id)}`),
  createOrder: (quoteId: string) =>
    request<any>(
      `/api/purchase-orders/from-quote/${encodeURIComponent(quoteId)}`,
      { method: 'POST' },
    ),
  approveOrder: (id: string) =>
    request<any>(`/api/purchase-orders/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
    }),
  issueOrder: (id: string) =>
    request<any>(`/api/purchase-orders/${encodeURIComponent(id)}/issue`, {
      method: 'POST',
    }),
  createReceipt: (poId: string, body: any) =>
    request<any>(`/api/goods-receipts/${encodeURIComponent(poId)}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  invoices: () => request<any[]>('/api/invoices'),
  invoice: (id: string) =>
    request<any>(`/api/invoices/${encodeURIComponent(id)}`),
  createInvoice: (body: any) =>
    request<any>('/api/invoices', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  verifyInvoice: (id: string) =>
    request<any>(`/api/invoices/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
    }),
  approveInvoice: (id: string) =>
    request<any>(`/api/invoices/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
    }),
  rejectInvoice: (id: string, reason: string) =>
    request<any>(`/api/invoices/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  budgets: () => request<any[]>('/api/budgets'),
  users: () => request<any[]>('/api/users'),
  notifications: () => request<any[]>('/api/notifications'),
  readNotification: (id: string) =>
    request<any>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),
  audit: (entityType?: string, entityId?: string) =>
    request<any[]>(
      `/api/audit?${new URLSearchParams({
        ...(entityType ? { entityType } : {}),
        ...(entityId ? { entityId } : {}),
      })}`,
    ),
  systemHealth: () => request<any>('/api/audit/system-health'),
  matchAudits: () => request<any>('/api/match-audit'),
  matchAuditDetail: (invoiceId: string) =>
    request<any>(`/api/match-audit/${encodeURIComponent(invoiceId)}`),
  runMatchAudit: (
    invoiceId: string,
    body: {
      priceWarnTolerancePct?: number;
      priceCritTolerancePct?: number;
    } = {},
  ) =>
    request<any>(
      `/api/match-audit/invoice/${encodeURIComponent(invoiceId)}/run`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),
  runBatchMatchAudit: (
    body: {
      priceWarnTolerancePct?: number;
      priceCritTolerancePct?: number;
    } = {},
  ) =>
    request<any>('/api/match-audit/run-batch', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  enqueueBatchMatchAudit: (
    body: {
      priceWarnTolerancePct?: number;
      priceCritTolerancePct?: number;
    } = {},
  ) =>
    request<BatchAuditJobResponse>('/api/match-audit/batch-jobs', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  batchMatchAuditStatus: (jobId: string) =>
    request<BatchAuditJobResponse>(
      `/api/match-audit/batch-jobs/${encodeURIComponent(jobId)}`,
    ),
  extractInvoice: (file: File) =>
    uploadMultipart<any>('/api/match-audit/extract-invoice', file),
  askAuditCopilot: (
    invoiceId: string,
    body: {
      question: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    },
    locale: 'en' | 'id' = 'en',
  ) =>
    request<AuditCopilotResponse>(
      `/api/match-audit/${encodeURIComponent(invoiceId)}/copilot`,
      {
        method: 'POST',
        headers: { 'Accept-Language': locale },
        body: JSON.stringify(body),
      },
    ),
  executeMatchAction: (
    invoiceId: string,
    body: { action: 'APPROVE' | 'HOLD' | 'DISPUTE'; note?: string },
  ) =>
    request<any>(
      `/api/match-audit/invoice/${encodeURIComponent(invoiceId)}/action`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),
  startDemo: async (
    role?: string,
    onWakeup?: (info: DemoWakeupInfo) => void,
  ) => {
    const retryDelaysMs = [1500, 2500, 3500, 4500];
    const maxAttempts = retryDelaysMs.length + 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await request<{
          accessToken: string;
          user: User;
          isDemo: boolean;
          organization: {
            id: string;
            name: string;
            slug: string;
            isDemo: boolean;
          };
          availableRoles: Array<{
            role: string;
            name: string;
            email: string;
            label: string;
          }>;
        }>(
          '/api/demo/start',
          {
            method: 'POST',
            body: JSON.stringify(role ? { role } : {}),
          },
          false,
          15_000,
        );
      } catch (err) {
        if (attempt >= maxAttempts || !isTransientServerWakeupError(err)) {
          throw err;
        }
        const delayMs = retryDelaysMs[attempt - 1] ?? 3000;
        onWakeup?.({ attempt: attempt + 1, maxAttempts, delayMs });
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw new Error('Demo server did not respond in time.');
  },
  demoStatus: () =>
    request<{
      isDemo: boolean;
      organization: { id: string; name: string; slug: string } | null;
      availableRoles: Array<{
        role: string;
        name: string;
        email: string;
        label: string;
      }>;
    }>('/api/demo/status'),
  switchDemoRole: (role: string) =>
    request<{
      accessToken: string;
      user: User;
      isDemo: boolean;
      availableRoles: Array<{
        role: string;
        name: string;
        email: string;
        label: string;
      }>;
    }>('/api/demo/switch-role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),
  resetDemoData: () =>
    request<{
      accessToken: string;
      user: User;
      isDemo: boolean;
      resetAt: string;
      availableRoles: Array<{
        role: string;
        name: string;
        email: string;
        label: string;
      }>;
    }>('/api/demo/reset', {
      method: 'POST',
    }),
};
