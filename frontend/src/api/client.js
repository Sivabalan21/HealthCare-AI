import axios from 'axios';

const AUTH_URL = import.meta.env.VITE_AUTH_API_URL || '/api/auth';
const HC_URL = import.meta.env.VITE_HEALTHCARE_API_URL || '/api';
const NOTIF_URL = import.meta.env.VITE_NOTIFICATIONS_API_URL || '/api/notifications';
const APPROVALS_URL = import.meta.env.VITE_APPROVALS_API_URL || '/api/approvals';

function createClient(baseURL) {
  const client = axios.create({ baseURL, headers: { 'Content-Type': 'application/json' } });

  client.interceptors.request.use((config) => {
    const token = localStorage.getItem('accessToken');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  });

  client.interceptors.response.use(
    (res) => res,
    async (error) => {
      const original = error.config;
      if (error.response?.status === 401 && !original._retry && original.url !== '/refresh') {
        original._retry = true;
        try {
          const refreshToken = localStorage.getItem('refreshToken');
          if (!refreshToken) throw new Error('No refresh token');
          const res = await axios.post(`${AUTH_URL}/refresh`, { refreshToken });
          localStorage.setItem('accessToken', res.data.accessToken);
          localStorage.setItem('refreshToken', res.data.refreshToken);
          original.headers.Authorization = `Bearer ${res.data.accessToken}`;
          return client(original);
        } catch {
          localStorage.clear();
          window.location.href = '/login';
        }
      }
      return Promise.reject(error);
    }
  );

  return client;
}

export const authClient = createClient(AUTH_URL);
export const hcClient = createClient(HC_URL);
export const notifClient = createClient(NOTIF_URL);
export const approvalsClient = createClient(APPROVALS_URL);
