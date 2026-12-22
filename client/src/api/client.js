const BASE_URL = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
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
};
