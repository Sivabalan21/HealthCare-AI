import { authClient } from './client';

export const authAPI = {
  login: async (email, password) => {
    const res = await authClient.post('/login', { email, password });
    return res.data;
  },
  logout: async (refreshToken) => {
    await authClient.post('/logout', { refreshToken });
  },
  me: async () => {
    const res = await authClient.get('/me');
    return res.data;
  },
};
