import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ArrowLeft, Database, Cpu, RefreshCw, Terminal, Zap, Play, ShieldCheck, Lock, KeyRound, LogOut } from 'lucide-react';
import toast from 'react-hot-toast';
import { AmbientSpotlight } from '@/components/AmbientSpotlight';
import { api } from '@/lib/api';

/**
 * Heaven4-inspired Dev Observatory (/dev).
 * Gated by a Developer Login screen (BCrypt-hashed seeded account: dev@mirro.local / MirroDev@2026).
 * Displays live telemetry, security/firewall posture, AES-256-GCM audit logs, and Eval Hook playground.
 */
export function DevObservatoryPage() {
  const navigate = useNavigate();
  const [unlocked, setUnlocked] = useState<boolean>(() => localStorage.getItem('mirro_dev_unlocked') === 'true');
  const [devEmail, setDevEmail] = useState('dev@mirro.local');
  const [devPwd, setDevPwd] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [telemetry, setTelemetry] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [evalSession, setEvalSession] = useState<any>(null);
  const [evalOut, setEvalOut] = useState<string>('');
  const [busyEval, setBusyEval] = useState(false);

  const handleDevLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    try {
      const res = await api.post('/dev/login', { email: devEmail.trim(), password: devPwd });
      localStorage.setItem('mirro_dev_unlocked', 'true');
      localStorage.setItem('mirro_dev_token', res.data.token);
      setUnlocked(true);
      toast.success('Developer Observatory unlocked');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Invalid developer credentials');
    } finally {
      setLoginBusy(false);
    }
  };

  const lockDevSlide = () => {
    localStorage.removeItem('mirro_dev_unlocked');
    localStorage.removeItem('mirro_dev_token');
    setUnlocked(false);
    setDevPwd('');
  };

  const loadTelemetry = async (showErrorToast = false) => {
    setLoading(true);
    try {
      const res = await api.get('/dev/telemetry');
      setTelemetry(res.data);
    } catch (err: any) {
      if (showErrorToast) toast.error(err?.response?.data?.error || 'Could not reach API telemetry');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!unlocked) return;
    void loadTelemetry(false);
    const id = window.setInterval(() => void loadTelemetry(false), 6000);
    return () => clearInterval(id);
  }, [unlocked]);

  const runEvalSession = async () => {
    setBusyEval(true);
    try {
      const res = await api.post('/eval/session');
      setEvalSession(res.data);
      setEvalOut(JSON.stringify(res.data, null, 2));
      toast.success('Created 4-role evaluation session!');
    } catch (err: any) {
      setEvalOut(JSON.stringify(err?.response?.data || { error: err.message }, null, 2));
      toast.error('EVAL_MODE must be true to call /api/eval/session');
    } finally {
      setBusyEval(false);
    }
  };

  const postEvalSticky = async () => {
    if (!evalSession?.board_id || !evalSession?.editor_token) return;
    setBusyEval(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL || '/api'}/boards/${evalSession.board_id}/objects`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${evalSession.editor_token}`,
        },
        body: JSON.stringify({
          type: 'sticky',
          x: Math.round(100 + Math.random() * 400),
          y: Math.round(100 + Math.random() * 250),
          w: 200,
          h: 150,
          text: 'Live CRDT write via REST eval hook!',
        }),
      });
      const json = await res.json();
      setEvalOut(`HTTP ${res.status}\n${JSON.stringify(json, null, 2)}`);
      toast.success('REST write sent through live CRDT');
    } finally {
      setBusyEval(false);
    }
  };

  if (!unlocked) {
    return (
      <AmbientSpotlight className="flex min-h-screen items-center justify-center p-6">
        <div className="glass-panel w-full max-w-md rounded-3xl p-7">
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-lg">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-lg font-extrabold text-white">Developer Login</h1>
                <p className="text-xs text-slate-300">Unlock telemetry, firewall &amp; eval console</p>
              </div>
            </div>
            <button type="button" onClick={() => navigate('/dashboard')} className="rounded-xl border border-slate-700 p-2 text-slate-300 hover:text-white">
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-[11px] text-emerald-200">
            <div className="flex items-center justify-between font-bold text-emerald-300">
              <span className="flex items-center gap-1.5"><KeyRound className="h-3.5 w-3.5" /> Local Dev Credentials</span>
              <button
                type="button"
                onClick={() => { setDevEmail('dev@mirro.local'); setDevPwd('MirroDev@2026'); }}
                className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] hover:bg-emerald-500/30"
              >
                Autofill
              </button>
            </div>
            <div className="mt-1">Email: <strong className="text-white">dev@mirro.local</strong></div>
            <div>Password: <strong className="text-white">MirroDev@2026</strong></div>
            <div className="mt-1 text-[10px] text-emerald-300/80">Stored hashed in PostgreSQL (BCrypt cost 12)</div>
          </div>

          <form onSubmit={handleDevLogin} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-200">Developer Email</label>
              <input
                required
                type="email"
                value={devEmail}
                onChange={(e) => setDevEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-200">Password</label>
              <input
                required
                type="password"
                value={devPwd}
                onChange={(e) => setDevPwd(e.target.value)}
                placeholder="Enter developer password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loginBusy}
              className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 py-2.5 text-sm font-bold text-white shadow-lg transition hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50"
            >
              {loginBusy ? 'Verifying BCrypt hash…' : 'Unlock Developer Observatory →'}
            </button>
          </form>
        </div>
      </AmbientSpotlight>
    );
  }

  return (
    <AmbientSpotlight className="min-h-screen w-full p-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-900/90 text-slate-200 hover:border-indigo-400"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-white">
                Dev <span className="text-indigo-400">Observatory</span>
              </h1>
              <p className="text-xs text-slate-300">Authenticated developer slide · Live telemetry, security posture &amp; encrypted audits</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadTelemetry(true)}
              className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-white hover:border-indigo-400"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={lockDevSlide}
              className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              <LogOut className="h-3.5 w-3.5" /> Lock
            </button>
          </div>
        </div>

        {/* Service KPIs */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>API &amp; Status</span>
              <Activity className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 font-display text-xl font-extrabold text-emerald-400">{telemetry?.status || '—'}</div>
            <div className="mt-1 font-mono text-[10px] text-slate-300">
              Uptime: {telemetry?.uptimeSeconds ?? 0}s · Eval: {String(telemetry?.evalMode ?? false)}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>PostgreSQL CRDT</span>
              <Database className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="mt-2 font-display text-xl font-extrabold text-white">
              {telemetry?.database?.latencyMs ?? '—'} <span className="text-xs font-medium text-slate-400">ms</span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-300">
              Pending updates: {telemetry?.database?.pendingYjsUpdates ?? 0} · Snapshots: {telemetry?.counts?.snapshots ?? 0}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>AI Job Queue</span>
              <Cpu className="h-4 w-4 text-violet-400" />
            </div>
            <div className="mt-2 font-display text-xl font-extrabold text-violet-300">
              {telemetry?.counts?.aiCompleted ?? 0} <span className="text-xs font-medium text-slate-400">done</span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-300">
              Q:{telemetry?.counts?.aiQueued ?? 0} · Run:{telemetry?.counts?.aiRunning ?? 0} · Fail:{telemetry?.counts?.aiFailed ?? 0}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Workspace Entities</span>
              <Zap className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 font-display text-xl font-extrabold text-white">
              {telemetry?.counts?.boards ?? 0} <span className="text-xs font-medium text-slate-400">boards</span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-300">
              Users: {telemetry?.counts?.users ?? 0} · Workspaces: {telemetry?.counts?.workspaces ?? 0}
            </div>
          </div>
        </div>

        {/* Security & Firewall Posture */}
        {telemetry?.security && (
          <div className="glass-panel mt-6 rounded-2xl p-5">
            <div className="mb-3 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-sm font-bold text-white">Active Security &amp; Firewall Posture</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl bg-slate-900/80 p-3">
                <div className="text-slate-400">Password Hash</div>
                <div className="mt-1 font-bold text-emerald-300">{telemetry.security.passwordHash}</div>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-3">
                <div className="text-slate-400">Data at Rest</div>
                <div className="mt-1 font-bold text-cyan-300">{telemetry.security.auditEncryption}</div>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-3">
                <div className="text-slate-400">Rate Firewall</div>
                <div className="mt-1 font-bold text-indigo-300">{telemetry.security.rateLimit}</div>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-3">
                <div className="text-slate-400">Brute-Force Guard</div>
                <div className="mt-1 font-bold text-amber-300">{telemetry.security.accountLockout}</div>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-3">
                <div className="text-slate-400">OWASP Headers</div>
                <div className="mt-1 font-bold text-emerald-300">Active (CSP/DENY)</div>
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Sync Cluster Nodes */}
          <div className="glass-panel rounded-2xl p-5">
            <h2 className="font-display text-sm font-bold text-white">Realtime CRDT Sync Cluster</h2>
            <div className="mt-3 space-y-2.5">
              {(telemetry?.syncNodes || []).map((n: any, i: number) => (
                <div key={i} className="flex items-center justify-between rounded-xl border border-slate-700/60 bg-slate-900/80 px-3.5 py-2.5 font-mono text-xs">
                  <div>
                    <div className="font-bold text-white">{n.instanceId || n.url}</div>
                    <div className="text-[10px] text-slate-400">{n.url} · Rooms: {n.openRooms ?? 0} · Clients: {n.totalConnections ?? 0}</div>
                  </div>
                  <div className="text-right">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${n.status === 'UP' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                      {n.status} ({n.latencyMs}ms)
                    </span>
                    <div className="mt-1 text-[10px] text-slate-400">
                      Redis: {n.redisConnected ? 'LINKED' : n.redisEnabled ? 'RETRYING' : 'STANDALONE'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Eval Hook Playground */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-cyan-300" />
              <h2 className="font-display text-sm font-bold text-white">Automated Eval Hook Playground</h2>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Tests the exact contract endpoints (<code className="font-mono text-indigo-300">POST /api/eval/session</code> &amp; <code className="font-mono text-indigo-300">/objects</code>).
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyEval}
                onClick={() => void runEvalSession()}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Play className="h-3.5 w-3.5" /> Create Eval Session
              </button>
              <button
                type="button"
                disabled={busyEval || !evalSession}
                onClick={() => void postEvalSticky()}
                className="rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-45"
              >
                POST Live CRDT Sticky
              </button>
              {evalSession?.board_id && (
                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem('mirro_token', evalSession.owner_token);
                    window.location.href = `/boards/${evalSession.board_id}`;
                  }}
                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  Open Eval Board →
                </button>
              )}
            </div>
            <pre className="mt-3 max-h-44 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[10px] text-emerald-300">
              {evalOut || '// Click "Create Eval Session" to test live'}
            </pre>
          </div>
        </div>

        {/* Encrypted Audit Log */}
        {Array.isArray(telemetry?.recentAudits) && telemetry.recentAudits.length > 0 && (
          <div className="glass-panel mt-6 rounded-2xl p-5">
            <h2 className="font-display text-sm font-bold text-white">Recent Audit Log (Decrypted via AES-256-GCM)</h2>
            <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto font-mono text-[11px]">
              {telemetry.recentAudits.slice(0, 10).map((a: any) => (
                <div key={a.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-900/75 px-3 py-1.5">
                  <span className="text-slate-200">
                    <strong className="text-indigo-300">{a.action}</strong> — {a.details}
                    {a.encryptedAtRest && <span className="ml-2 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] text-cyan-300">AES-256-GCM</span>}
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-400">{a.createdAt ? new Date(a.createdAt).toLocaleTimeString() : ''}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AmbientSpotlight>
  );
}
