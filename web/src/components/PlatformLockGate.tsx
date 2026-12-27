import { useEffect, useState } from 'react';
import { Wrench, RefreshCw, ShieldAlert, Clock, ArrowRight } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';

interface LifecycleState {
  status: 'ACTIVE' | 'PAUSED';
  mode: string;
  publicTitle: string;
  publicMessage: string;
  resumeEstimate?: string | null;
}

/**
 * Heaven4-inspired global maintenance / update / hotfix lock gate.
 * Keeps /dev unlocked so developers can run diagnostics and resume the platform anytime.
 */
export function PlatformLockGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<LifecycleState | null>(null);
  const [checking, setChecking] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const check = async () => {
    setChecking(true);
    try {
      const res = await api.get('/platform/status');
      setState(res.data);
    } catch {
      // If API unreachable momentarily, avoid locking users out prematurely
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
  const isPaused = state && state.status !== 'ACTIVE' && !isDevRoute;

  if (!isPaused) return <>{children}</>;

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
          <button
            type="button"
            onClick={() => navigate('/dev')}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-indigo-400"
          >
            Developer Access <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
