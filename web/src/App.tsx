import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from '@/lib/auth';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { BoardPage } from '@/pages/BoardPage';
import { JoinPage } from '@/pages/JoinPage';
import { DevObservatoryPage } from '@/pages/DevObservatoryPage';
import { FloatingDevSwitcher } from '@/components/FloatingDevSwitcher';

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070B14] text-sm text-slate-300">
        Loading workspace…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
          <Route path="/boards/:boardId" element={<Protected><BoardPage /></Protected>} />
          <Route path="/join/:token" element={<Protected><JoinPage /></Protected>} />
          <Route path="/dev" element={<DevObservatoryPage />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
        <FloatingDevSwitcher />
        <Toaster
          position="top-center"
          toastOptions={{
            style: {
              background: '#0F172A',
              color: '#F8FAFC',
              border: '1px solid rgba(148,163,184,0.22)',
              fontSize: '12px',
            },
          }}
        />
      </BrowserRouter>
    </AuthProvider>
  );
}

