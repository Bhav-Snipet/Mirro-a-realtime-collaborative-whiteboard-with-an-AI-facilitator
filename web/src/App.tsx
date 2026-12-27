import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from '@/lib/auth';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { BoardPage } from '@/pages/BoardPage';
import { JoinPage } from '@/pages/JoinPage';
import { DevObservatoryPage } from '@/pages/DevObservatoryPage';
import { PlatformLockGate } from '@/components/PlatformLockGate';
import { FeedbackLauncher } from '@/components/FeedbackModal';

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

function DevProtected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070B14] text-sm text-slate-300">
        Loading…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!user.isDeveloper) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <PlatformLockGate>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
            <Route path="/boards/:boardId" element={<Protected><BoardPage /></Protected>} />
            <Route path="/join/:token" element={<Protected><JoinPage /></Protected>} />
            <Route path="/dev" element={<DevProtected><DevObservatoryPage /></DevProtected>} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          <FeedbackLauncher />
        </PlatformLockGate>
        <Toaster
          position="bottom-center"
          containerStyle={{ bottom: 68 }}
          toastOptions={{
            style: {
              background: '#0F172A',
              color: '#F8FAFC',
              border: '1px solid rgba(148,163,184,0.28)',
              fontSize: '12px',
              boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
            },
          }}
        />
      </BrowserRouter>
    </AuthProvider>
  );
}

