const BASE_URL = '/api';

async function request(path, options = {}) {
  const { headers = {}, ...rest } = options;
  const res = await fetch(`${BASE_URL}${path}`, {
    ...rest,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getDashboard: () => request('/dashboard'),
  getEmployees: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v != null)
    ).toString();
    return request(`/employees${qs ? `?${qs}` : ''}`);
  },
  createEmployee: (payload) =>
    request('/employees', { method: 'POST', body: JSON.stringify(payload) }),
  updateEmployee: (id, payload) =>
    request(`/employees/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteEmployee: (id) => request(`/employees/${id}`, { method: 'DELETE' }),
  getSites: () => request('/sites'),
  createSite: (payload) =>
    request('/sites', { method: 'POST', body: JSON.stringify(payload) }),
  getAttendance: () => request('/attendance'),
  clockIn: (employeeId, shift) =>
    request('/attendance/clock-in', {
      method: 'POST',
      body: JSON.stringify({ employeeId, shift }),
    }),
  clockOut: (id) => request(`/attendance/${id}/clock-out`, { method: 'POST' }),
  getLeaves: () => request('/leaves'),
  createLeave: (payload) =>
    request('/leaves', { method: 'POST', body: JSON.stringify(payload) }),
  updateLeaveStatus: (id, status) =>
    request(`/leaves/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  getCertifications: () => request('/certifications'),
  createCertification: (payload) =>
    request('/certifications', { method: 'POST', body: JSON.stringify(payload) }),
  renewCertification: (id, expiryDate) =>
    request(`/certifications/${id}/renew`, {
      method: 'PATCH',
      body: JSON.stringify({ expiryDate }),
    }),
  getPayroll: () => request('/payroll'),

  // Health
  getHealth: () => request('/health'),
  getGtmHealth: () => request('/health/gtm'),

  // Edge, CDN, WAF, GTM & reCAPTCHA
  getSecurityProviders: () => request('/security/providers'),
  updateSecurityProvider: (id, payload) =>
    request(`/security/providers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  getSecurityEvents: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v != null)
    ).toString();
    return request(`/security/events${qs ? `?${qs}` : ''}`);
  },
  verifyRecaptcha: (token, action = 'submit') =>
    request('/security/recaptcha/verify', {
      method: 'POST',
      body: JSON.stringify({ token, action }),
    }),
  purgeCloudflareCache: (payload = {}) =>
    request('/security/cloudflare/purge', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  inspectWafSample: (sample, provider = 'akamai_waf') =>
    request('/security/waf/inspect', {
      method: 'POST',
      body: JSON.stringify({ sample, provider }),
    }),

  // Cloud Storage & Documents (S3, GCS, Cloudflare R2, Local)
  getStorageProviders: () => request('/storage/providers'),
  updateStorageProvider: (id, payload) =>
    request(`/storage/providers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  testStorageProvider: (provider) =>
    request('/storage/test', { method: 'POST', body: JSON.stringify({ provider }) }),
  getDocuments: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v != null)
    ).toString();
    return request(`/documents${qs ? `?${qs}` : ''}`);
  },
  uploadDocument: (payload) =>
    request('/documents', { method: 'POST', body: JSON.stringify(payload) }),
  deleteDocument: (id) => request(`/documents/${id}`, { method: 'DELETE' }),

  // AI Agents (Claude MCP & Microsoft 365 Copilot)
  getAiAgentsStatus: () => request('/ai/agents/status'),
  updateAiAgent: (id, payload) =>
    request(`/ai/agents/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  getAiActivity: () => request('/ai/activity'),
  callMcp: (method, params = {}) =>
    request('/ai/mcp', {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
    }),
  chatClaude: (message, tool = '') =>
    request('/ai/claude/chat', {
      method: 'POST',
      body: JSON.stringify({ message, tool }),
    }),
  queryM365Agent: (query, tool = '') =>
    request('/ai/m365/agent', {
      method: 'POST',
      body: JSON.stringify({ query, tool }),
    }),
};
