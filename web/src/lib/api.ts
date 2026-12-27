import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('mirro_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const path = window.location.pathname;
    if (err?.response?.status === 401 && !path.startsWith('/login') && !path.startsWith('/dev')) {
      localStorage.removeItem('mirro_token');
      localStorage.removeItem('mirro_user');
    }
    return Promise.reject(err);
  }
);

export function getWsUrl(boardId: string): string {
  const token = localStorage.getItem('mirro_token') || '';
  const configured = import.meta.env.VITE_WS_URL || '/ws';
  if (configured.startsWith('ws://') || configured.startsWith('wss://')) {
    return `${configured.replace(/\/+$/, '')}/${encodeURIComponent(boardId)}?token=${encodeURIComponent(token)}`;
  }
  if (configured.startsWith('http://') || configured.startsWith('https://')) {
    const wsBase = configured.replace(/^http/, 'ws').replace(/\/+$/, '');
    return `${wsBase}/${encodeURIComponent(boardId)}?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${configured.replace(/\/+$/, '')}/${encodeURIComponent(boardId)}?token=${encodeURIComponent(token)}`;
}

