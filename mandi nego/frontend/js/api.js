/**
 * API Client for Agri Mandi AI Negotiator
 * Uses relative /api base and attaches JWT Bearer token automatically.
 */
const API_BASE = window.AGRI_NEGOTIATOR_API_BASE || '/api';

export function getAuthToken() {
  if (
    window.location.pathname.endsWith('buyer.html') ||
    window.location.pathname.startsWith('/buyer')
  ) {
    return localStorage.getItem('agri_buyer_token') || '';
  }
  return localStorage.getItem('agri_auth_token') || localStorage.getItem('agrimitra_auth_token') || '';
}

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const message = payload?.error?.message || `Request failed (${response.status})`;
    const err = new Error(message);
    err.code = payload?.error?.code || 'API_ERROR';
    err.details = payload?.error?.details;
    err.status = response.status;
    throw err;
  }

  return payload.data;
}

export async function fetchAuthorizedImageBlobUrl(cropId, fileId) {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}/crops/${cropId}/images/${fileId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Image unavailable');
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export const negotiatorApi = {
  getHealth: () => request('/health'),
  registerAuth: (body) =>
    request('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  loginAuth: (username, password) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  getAuthMe: () => request('/auth/me'),
  getDashboardSummary: () => request('/dashboard/summary'),
  getMandiMeta: () => request('/mandi/meta'),
  getMlEvaluation: () => request('/mandi/evaluation'),
  getLiveMarket: (commodity = '') =>
    request(`/mandi/live-market${commodity ? `?commodity=${encodeURIComponent(commodity)}` : ''}`),
  createCropWithImages: (formData, onProgress = null) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/crops`);
      const token = getAuthToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      if (onProgress) {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) onProgress(Math.round((ev.loaded / ev.total) * 100));
        };
      }
      xhr.onload = () => {
        try {
          const payload = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && payload.success !== false) {
            resolve(payload.data);
          } else {
            reject(new Error(payload?.error?.message || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error('Invalid server response during crop upload'));
        }
      };
      xhr.onerror = () => reject(new Error('Network error while uploading crop images'));
      xhr.send(formData);
    }),
  deleteCrop: (id) => request(`/crops/${id}`, { method: 'DELETE' }),
  listCrops: () => request('/crops'),
  listAvailableCrops: (filters = {}) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.set(k, String(v).trim());
      }
    });
    const qs = params.toString();
    return request(`/crops/available${qs ? `?${qs}` : ''}`);
  },
  listCropImages: (cropId) => request(`/crops/${cropId}/images`),
  buyerExpressInterest: (cropId, body) =>
    request(`/crops/${cropId}/buyer-offer`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  predictPrice: (body) =>
    request('/mandi/predict-price', { method: 'POST', body: JSON.stringify(body) }),
  getPriceHistory: (commodity, state = '', mandi = '') => {
    const params = new URLSearchParams({ commodity });
    if (state) params.set('state', state);
    if (mandi) params.set('mandi', mandi);
    return request(`/mandi/price-history?${params.toString()}`);
  },
  findBestMandi: (body) =>
    request('/mandi/find-best-mandi', { method: 'POST', body: JSON.stringify(body) }),
  getSellTiming: (body) =>
    request('/mandi/sell-timing', { method: 'POST', body: JSON.stringify(body) }),
  matchBuyers: (body) =>
    request('/mandi/match-buyers', { method: 'POST', body: JSON.stringify(body) }),
  listBuyers: () => request('/buyers'),
  getBuyerActivationStatus: (id) => request(`/buyers/activation-status/${id}`),
  getBuyerNegotiations: (buyerId, archived = false) =>
    request(`/buyers/${buyerId}/negotiations?archived=${archived}`),
  registerBuyer: (body) =>
    request('/buyers', { method: 'POST', body: JSON.stringify(body) }),
  loginBuyer: (identifier, password) =>
    request('/buyers/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  startNegotiation: (body) =>
    request('/negotiations/start', { method: 'POST', body: JSON.stringify(body) }),
  counterNegotiation: (id, body = {}) =>
    request(`/negotiations/${id}/counter`, { method: 'POST', body: JSON.stringify(body) }),
  getNegotiation: (id, buyerId = null) =>
    request(`/negotiations/${id}${buyerId ? `?buyerId=${encodeURIComponent(buyerId)}` : ''}`),
  listNegotiations: (archived = false) => request(`/negotiations?archived=${archived}`),
  stopNegotiation: (id, reason) =>
    request(`/negotiations/${id}/stop`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  buyerDeclineNegotiation: (id, buyerId, reason) =>
    request(`/negotiations/${id}/buyer-decline`, {
      method: 'POST',
      body: JSON.stringify({ buyerId, reason }),
    }),
  archiveNegotiation: (id, archive = true) =>
    request(`/negotiations/${id}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archive }),
    }),
  getRecommendation: (id) => request(`/negotiations/${id}/recommendation`),
  acceptDeal: (id, body = {}) =>
    request(`/deals/${id}/accept`, {
      method: 'POST',
      headers: {
        'x-idempotency-key': `accept-${id}-${Date.now()}`,
      },
      body: JSON.stringify(body),
    }),
  rejectDeal: (id, reason = '') =>
    request(`/deals/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  scheduleDealTransport: (dealId, body) =>
    request(`/deals/${dealId}/transport`, { method: 'POST', body: JSON.stringify(body) }),
  updateDealPayment: (dealId, body) =>
    request(`/deals/${dealId}/payment`, { method: 'POST', body: JSON.stringify(body) }),
  listDeals: () => request('/deals'),
  getDeal: (id) => request(`/deals/${id}`),
  listNotifications: ({ role, buyerId, includeArchived = false } = {}) => {
    const params = new URLSearchParams();
    if (role) params.set('role', role);
    if (buyerId) params.set('buyerId', buyerId);
    if (includeArchived) params.set('includeArchived', 'true');
    return request(`/notifications?${params.toString()}`);
  },
  getBuyer: (id) => request(`/buyers/${id}`),
  updateBuyerProfile: (body) =>
    request('/buyers/me/profile', { method: 'PATCH', body: JSON.stringify(body) }),
  markNotificationRead: (id) => request(`/notifications/${id}/read`, { method: 'PATCH' }),
  archiveNotification: (id) => request(`/notifications/${id}/archive`, { method: 'PATCH' }),
};
