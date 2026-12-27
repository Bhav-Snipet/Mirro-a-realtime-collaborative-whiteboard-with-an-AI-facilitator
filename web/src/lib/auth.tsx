import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { UserInfo } from '@/types';

interface AuthContextValue {
  user: UserInfo | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (displayName: string, email: string, password: string) => Promise<void>;
  setSessionToken: (token: string, user?: UserInfo) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('mirro_token'));
  const [user, setUser] = useState<UserInfo | null>(() => {
    const raw = localStorage.getItem('mirro_user');
    try {
      return raw ? (JSON.parse(raw) as UserInfo) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(Boolean(token));

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    api.get('/auth/me')
      .then((res) => {
        setUser(res.data.user);
        localStorage.setItem('mirro_user', JSON.stringify(res.data.user));
      })
      .catch(() => {
        localStorage.removeItem('mirro_token');
        localStorage.removeItem('mirro_user');
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [token]);

  const login = async (email: string, password: string) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('mirro_token', res.data.token);
    localStorage.setItem('mirro_user', JSON.stringify(res.data.user));
    setToken(res.data.token);
    setUser(res.data.user);
  };

  const register = async (displayName: string, email: string, password: string) => {
    const res = await api.post('/auth/register', { displayName, email, password });
    localStorage.setItem('mirro_token', res.data.token);
    localStorage.setItem('mirro_user', JSON.stringify(res.data.user));
    setToken(res.data.token);
    setUser(res.data.user);
  };

  const setSessionToken = async (nextToken: string, nextUser?: UserInfo) => {
    localStorage.setItem('mirro_token', nextToken);
    setToken(nextToken);
    if (nextUser) {
      localStorage.setItem('mirro_user', JSON.stringify(nextUser));
      setUser(nextUser);
    } else {
      const res = await api.get('/auth/me');
      localStorage.setItem('mirro_user', JSON.stringify(res.data.user));
      setUser(res.data.user);
    }
  };

  const logout = () => {
    localStorage.removeItem('mirro_token');
    localStorage.removeItem('mirro_user');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, setSessionToken, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

