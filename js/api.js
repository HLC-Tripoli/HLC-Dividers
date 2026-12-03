// عميل API الموحد لمنظومة المقسمات — هاتف ليبيا
const API_BASE = '/api/v1';

async function apiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

window.Api = {
  getSetupStatus: () => apiRequest('/auth/setup-status'),
  setupFirstAdmin: (payload) =>
    apiRequest('/auth/setup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  me: () => apiRequest('/auth/me'),
  changePassword: (payload) =>
    apiRequest('/auth/change-password', { method: 'POST', body: JSON.stringify(payload) }),

  getUsers: () => apiRequest('/users'),
  createUser: (payload) =>
    apiRequest('/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id, payload) =>
    apiRequest(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteUser: (id) => apiRequest(`/users/${id}`, { method: 'DELETE' }),

  getSettings: () => apiRequest('/settings'),
  updateSettings: (payload) =>
    apiRequest('/settings', { method: 'PUT', body: JSON.stringify(payload) }),

  getAuditLogs: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiRequest(`/audit${qs ? `?${qs}` : ''}`);
  },
};
