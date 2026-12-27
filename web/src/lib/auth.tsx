import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { UserInfo } from '@/types';

interface AuthContextValue {
  user: UserInfo | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserInfo>;
  register: (displayName: string, email: string, password: string) => Promise<UserInfo>;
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
        if (res.data.user?.isDeveloper) {
          localStorage.setItem('mirro_dev_token', token);
        }
      })
      .catch((err) => {
        // Only clear session on explicit auth rejection (401/403).
        // Never kick a developer or user out during API shutdown, restarts, or network blips!
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          localStorage.removeItem('mirro_token');
          localStorage.removeItem('mirro_user');
          localStorage.removeItem('mirro_dev_token');
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => setLoading(false));
  }, [token]);

  const login = async (email: string, password: string): Promise<UserInfo> => {
    const res = await api.post('/auth/login', { email, password });
    const nextUser = res.data.user as UserInfo;
    localStorage.setItem('mirro_token', res.data.token);
    localStorage.setItem('mirro_user', JSON.stringify(nextUser));
    if (nextUser.isDeveloper) {
      localStorage.setItem('mirro_dev_token', res.data.token);
    } else {
      localStorage.removeItem('mirro_dev_token');
    }
    setToken(res.data.token);
    setUser(nextUser);
    return nextUser;
  };

  const register = async (displayName: string, email: string, password: string): Promise<UserInfo> => {
    const res = await api.post('/auth/register', { displayName, email, password });
    const nextUser = res.data.user as UserInfo;
    localStorage.setItem('mirro_token', res.data.token);
    localStorage.setItem('mirro_user', JSON.stringify(nextUser));
    localStorage.removeItem('mirro_dev_token');
    setToken(res.data.token);
    setUser(nextUser);
    return nextUser;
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
    localStorage.removeItem('mirro_dev_token');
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

