import { useEffect, useState } from 'react';
import { Wrench, RefreshCw, ShieldAlert, Clock } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface LifecycleState {
  status: 'ACTIVE' | 'PAUSED';
  mode: string;
  publicTitle: string;
  publicMessage: string;
  resumeEstimate?: string | null;
}

/**
 * Global maintenance / update / hotfix / shutdown lock gate.
 * - Logged-in developers bypass this gate on EVERY route (including /dev, /dashboard, /boards/*).
 * - /login stays reachable so a developer can always sign back in even while the platform is paused
 *   or shut down (regular users see the lock screen immediately after signing in).
 */
export function PlatformLockGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<LifecycleState | null>(null);
  const [checking, setChecking] = useState(false);
  const location = useLocation();
  const { user } = useAuth();

  const check = async () => {
    setChecking(true);
    try {
      const res = await api.get('/platform/status');
      setState(res.data);
    } catch {
      // If API is restarting or temporarily unreachable, avoid kicking out active users/devs
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void check();
    const id = window.setInterval(() => void check(), 15_000);
    const handler = () => void check();
    window.addEventListener('mirro-lifecycle-updated', handler);
    return () => {
      clearInterval(id);
      window.removeEventListener('mirro-lifecycle-updated', handler);
    };
  }, []);

  const isDevRoute = location.pathname.startsWith('/dev');
  const isLoginRoute = location.pathname.startsWith('/login');
  const isDeveloper = Boolean(user?.isDeveloper);
  const isPaused = state && state.status !== 'ACTIVE' && !isDevRoute && !isLoginRoute && !isDeveloper;

  if (!isPaused) {
    return (
      <>
        {state && state.status !== 'ACTIVE' && isLoginRoute && (
          <div className="fixed inset-x-0 top-0 z-50 border-b border-amber-500/35 bg-amber-950/90 px-4 py-2 text-center text-xs font-medium text-amber-200 backdrop-blur">
            {state.publicTitle} — {state.publicMessage}
            {state.resumeEstimate ? ` (Est. resume: ${state.resumeEstimate})` : ''}
          </div>
        )}
        {children}
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#070B14] p-6 text-slate-100">
      <div className="pointer-events-none absolute -top-32 -left-32 h-[420px] w-[420px] rounded-full bg-amber-500/15 blur-[130px]" />
      <div className="glass-panel relative max-w-lg rounded-3xl p-8 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 shadow-lg">
          {state.mode === 'CRISIS_PAUSE' || state.mode === 'DISCONTINUED' ? (
            <ShieldAlert className="h-8 w-8" />
          ) : (
            <Wrench className="h-8 w-8" />
          )}
        </div>
        <span className="mt-4 inline-block rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
          {state.mode.replace(/_/g, ' ')}
        </span>
        <h1 className="mt-3 font-display text-2xl font-extrabold text-white">{state.publicTitle}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{state.publicMessage}</p>
        {state.resumeEstimate && (
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900/80 px-3.5 py-2 font-mono text-xs text-cyan-200">
            <Clock className="h-3.5 w-3.5" /> Estimated resume: {state.resumeEstimate}
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => void check()}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} /> Check Status
          </button>
        </div>
      </div>
    </div>
  );
}

