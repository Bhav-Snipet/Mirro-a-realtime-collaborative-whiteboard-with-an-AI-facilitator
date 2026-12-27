import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowLeft, Database, Cpu, RefreshCw, Terminal, Zap, Play,
  ShieldCheck, Lock, KeyRound, LogOut, Wrench, Users, CheckCircle2,
  XCircle, MessageSquareWarning, Ban, Unlock, Layers, Minimize2, ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AmbientSpotlight } from '@/components/AmbientSpotlight';
import { api } from '@/lib/api';

type DevTab = 'overview' | 'crdt' | 'lifecycle' | 'users' | 'integrity' | 'feedback';

const LIFECYCLE_MODES = [
  { id: 'ACTIVE', label: 'Online (Active)', desc: 'Normal public & team access', color: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' },
  { id: 'MAINTENANCE', label: 'Maintenance', desc: 'Planned downtime, safe DB pause', color: 'border-amber-500/50 bg-amber-500/15 text-amber-200' },
  { id: 'UPDATE_ROLLOUT', label: 'Platform Update', desc: 'Lock traffic while rolling upgrades', color: 'border-indigo-500/50 bg-indigo-500/15 text-indigo-200' },
  { id: 'HOTFIX', label: 'Bug / Hotfix Mode', desc: 'Diagnose & verify fixes safely', color: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200' },
  { id: 'CRISIS_PAUSE', label: 'Crisis Pause', desc: 'Emergency freeze for incidents', color: 'border-rose-500/50 bg-rose-500/15 text-rose-200' },
  { id: 'PAYMENT_HOLD', label: 'Settlement Hold', desc: 'Pause access pending settlement', color: 'border-orange-500/50 bg-orange-500/15 text-orange-200' },
  { id: 'DISCONTINUED', label: 'Discontinued', desc: 'End-of-contract archive lock', color: 'border-slate-500/50 bg-slate-700/40 text-slate-200' },
];

export function DevObservatoryPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [unlocked, setUnlocked] = useState<boolean>(() => Boolean(localStorage.getItem('mirro_dev_token')));
  const [devEmail, setDevEmail] = useState('dev@mirro.local');
  const [devPwd, setDevPwd] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<DevTab>(
    initialTab === 'crdt' || initialTab === 'lifecycle' || initialTab === 'users' || initialTab === 'integrity' || initialTab === 'feedback'
      ? initialTab
      : 'overview'
  );

  const [telemetry, setTelemetry] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [evalSession, setEvalSession] = useState<any>(null);
  const [evalOut, setEvalOut] = useState<string>('');
  const [busyEval, setBusyEval] = useState(false);

  // CRDT & storage inspector state
  const [crdtStats, setCrdtStats] = useState<any>(null);
  const [compactingId, setCompactingId] = useState<string | null>(null);

  // Lifecycle state
  const [lifecycle, setLifecycle] = useState<any>({ mode: 'ACTIVE', publicTitle: '', publicMessage: '', resumeEstimate: '' });
  const [savingLifecycle, setSavingLifecycle] = useState(false);

  // Users state
  const [users, setUsers] = useState<any[]>([]);
  const [blockReason, setBlockReason] = useState('Policy violation / abuse');
  const [cleaningEval, setCleaningEval] = useState(false);

  // Integrity suite state
  const [integrity, setIntegrity] = useState<any>(null);
  const [runningChecks, setRunningChecks] = useState(false);

  // Feedback inbox state
  const [reports, setReports] = useState<any[]>([]);
  const [reportFilter, setReportFilter] = useState<string>('ALL');
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  const devAuthHeaders = () => {
    const tok = localStorage.getItem('mirro_dev_token') || '';
    return tok ? { Authorization: `Bearer ${tok}` } : {};
  };

  const handleDevLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    try {
      const res = await api.post('/dev/login', { email: devEmail.trim(), password: devPwd });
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
    localStorage.removeItem('mirro_dev_token');
    setUnlocked(false);
    setDevPwd('');
  };

  const loadTelemetry = async (showToast = false) => {
    setLoading(true);
    try {
      const res = await api.get('/dev/telemetry');
      setTelemetry(res.data);
    } catch (err: any) {
      if (showToast) toast.error(err?.response?.data?.error || 'Could not reach API telemetry');
    } finally {
      setLoading(false);
    }
  };

  const loadLifecycle = async () => {
    const res = await api.get('/platform/status').catch(() => null);
    if (res?.data) setLifecycle(res.data);
  };

  const loadUsers = async () => {
    const res = await api.get('/dev/users', { headers: devAuthHeaders() }).catch(() => null);
    if (res?.data?.users) setUsers(res.data.users);
  };

  const loadFeedback = async () => {
    const res = await api.get('/dev/feedback', { headers: devAuthHeaders() }).catch(() => null);
    if (res?.data?.reports) setReports(res.data.reports);
  };

  const loadCrdtStats = async () => {
    const res = await api.get('/dev/crdt-stats', { headers: devAuthHeaders() }).catch(() => null);
    if (res?.data) setCrdtStats(res.data);
  };

  const compactBoard = async (boardId: string, title: string) => {
    setCompactingId(boardId);
    try {
      const res = await api.post(`/dev/boards/${boardId}/compact`, {}, { headers: devAuthHeaders() });
      toast.success(`Compacted "${title}" (${res.data?.compactedRows ?? 0} updates folded)`);
      void loadCrdtStats();
      void loadTelemetry(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Compaction failed (ensure sync server is running)');
    } finally {
      setCompactingId(null);
    }
  };

  const openAsRole = async (role: 'owner' | 'editor' | 'commenter' | 'viewer') => {
    let session = evalSession;
    if (!session?.board_id) {
      setBusyEval(true);
      try {
        const res = await api.post('/eval/session');
        session = res.data;
        setEvalSession(session);
        setEvalOut(JSON.stringify(session, null, 2));
      } catch {
        toast.error('EVAL_MODE must be true to launch role perspective switcher');
        setBusyEval(false);
        return;
      } finally {
        setBusyEval(false);
      }
    }
    const tokenKey = `${role}_token`;
    const roleToken = session[tokenKey];
    if (!roleToken) return;
    localStorage.setItem('mirro_token', roleToken);
    localStorage.setItem('mirro_user', JSON.stringify({
      id: `eval-${role}`,
      email: `${role}@eval.mirro.local`,
      displayName: `Eval ${role[0].toUpperCase()}${role.slice(1)}`,
      avatarColor: role === 'owner' ? '#6366F1' : role === 'editor' ? '#10B981' : role === 'commenter' ? '#F59E0B' : '#94A3B8',
    }));
    toast.success(`Switching perspective to ${role.toUpperCase()}`);
    window.location.href = `/boards/${session.board_id}`;
  };

  useEffect(() => {
    if (!unlocked) return;
    void loadTelemetry(false);
    void loadLifecycle();
    void loadUsers();
    void loadFeedback();
    void loadCrdtStats();
    const id = window.setInterval(() => void loadTelemetry(false), 7000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked]);

  const applyLifecycle = async (modeOverride?: string) => {
    setSavingLifecycle(true);
    try {
      const payload = {
        mode: modeOverride || lifecycle.mode,
        publicTitle: modeOverride === 'ACTIVE' ? '' : lifecycle.publicTitle,
        publicMessage: modeOverride === 'ACTIVE' ? '' : lifecycle.publicMessage,
        resumeEstimate: modeOverride === 'ACTIVE' ? '' : lifecycle.resumeEstimate,
      };
      const res = await api.post('/dev/lifecycle', payload, { headers: devAuthHeaders() });
      setLifecycle(res.data);
      window.dispatchEvent(new Event('mirro-lifecycle-updated'));
      toast.success(`Platform mode set to ${res.data.mode}`);
      void loadTelemetry(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to update lifecycle');
    } finally {
      setSavingLifecycle(false);
    }
  };

  const cleanupEvalData = async () => {
    setCleaningEval(true);
    try {
      const res = await api.post('/dev/cleanup-eval', {}, { headers: devAuthHeaders() });
      toast.success(`Cleaned ${res.data.deletedBoards} eval boards & ${res.data.deletedUsers} QA users`);
      void loadUsers();
      void loadCrdtStats();
      void loadTelemetry(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Cleanup failed');
    } finally {
      setCleaningEval(false);
    }
  };

  const toggleBlock = async (u: any) => {
    try {
      if (u.blocked) {
        await api.post(`/dev/users/${u.id}/unblock`, {}, { headers: devAuthHeaders() });
        toast.success(`Unblocked ${u.email}`);
      } else {
        await api.post(`/dev/users/${u.id}/block`, { reason: blockReason }, { headers: devAuthHeaders() });
        toast.success(`Blocked ${u.email} (active tokens invalidated immediately)`);
      }
      void loadUsers();
      void loadTelemetry(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Action failed');
    }
  };

  const runDiagnostics = async () => {
    setRunningChecks(true);
    try {
      const res = await api.post('/dev/diagnostics/run', {}, { headers: devAuthHeaders() });
      setIntegrity(res.data);
      toast.success(`Integrity suite complete: ${res.data.passed}/${res.data.total} passed`);
      void loadTelemetry(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Integrity checks failed');
    } finally {
      setRunningChecks(false);
    }
  };

  const updateReportStatus = async (id: string, status: string) => {
    try {
      await api.patch(`/dev/feedback/${id}`, { status }, { headers: devAuthHeaders() });
      toast.success(`Marked report as ${status}`);
      void loadFeedback();
    } catch {
      toast.error('Failed to update status');
    }
  };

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
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${evalSession.editor_token}` },
        body: JSON.stringify({
          type: 'sticky', x: Math.round(100 + Math.random() * 400), y: Math.round(100 + Math.random() * 250),
          w: 200, h: 150, text: 'Live CRDT write via REST eval hook!',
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
                <p className="text-xs text-slate-300">Unlock lifecycle, user control, tests &amp; reports</p>
              </div>
            </div>
            <button type="button" onClick={() => navigate('/dashboard')} className="rounded-xl border border-slate-700 p-2 text-slate-300 hover:text-white">
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
          <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-[11px] text-emerald-200">
            <div className="flex items-center justify-between font-bold text-emerald-300">
              <span className="flex items-center gap-1.5"><KeyRound className="h-3.5 w-3.5" /> Local Dev Credentials</span>
              <button type="button" onClick={() => { setDevEmail('dev@mirro.local'); setDevPwd('MirroDev@2026'); }} className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] hover:bg-emerald-500/30">
                Autofill
              </button>
            </div>
            <div className="mt-1">Email: <strong className="text-white">dev@mirro.local</strong></div>
            <div>Password: <strong className="text-white">MirroDev@2026</strong></div>
            <div className="mt-1 text-[10px] text-emerald-300/80">Stored hashed in PostgreSQL (BCrypt cost 12)</div>
          </div>
          <form onSubmit={handleDevLogin} className="space-y-3">
            <input required type="email" value={devEmail} onChange={(e) => setDevEmail(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none" />
            <input required type="password" value={devPwd} onChange={(e) => setDevPwd(e.target.value)} placeholder="Developer password" className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none" />
            <button type="submit" disabled={loginBusy} className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 py-2.5 text-sm font-bold text-white hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50">
              {loginBusy ? 'Verifying…' : 'Unlock Developer Observatory →'}
            </button>
          </form>
        </div>
      </AmbientSpotlight>
    );
  }

  const filteredReports = reportFilter === 'ALL' ? reports : reports.filter((r) => r.category === reportFilter);
  const openReportsCount = reports.filter((r) => r.status === 'OPEN').length;

  return (
    <AmbientSpotlight className="min-h-screen w-full p-6 pb-20">
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => navigate('/dashboard')} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-900/90 text-slate-200 hover:border-indigo-400">
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="font-display text-2xl font-extrabold text-white">
                Dev <span className="text-indigo-400">Observatory</span>
              </h1>
              <p className="text-xs text-slate-300">
                Platform mode: <strong className={lifecycle.status === 'ACTIVE' ? 'text-emerald-400' : 'text-amber-300'}>{lifecycle.mode}</strong> · {users.length} users · {openReportsCount} open reports
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => { void loadTelemetry(true); void loadUsers(); void loadFeedback(); void loadLifecycle(); void loadCrdtStats(); }} className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-white hover:border-indigo-400">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={lockDevSlide} className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25">
              <LogOut className="h-3.5 w-3.5" /> Lock
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-b border-slate-800 pb-3">
          {[
            { id: 'overview', label: 'Overview & Security', icon: Activity },
            { id: 'crdt', label: 'CRDT & Roles', icon: Layers },
            { id: 'lifecycle', label: 'Maintenance & Updates', icon: Wrench },
            { id: 'users', label: `Users (${users.length})`, icon: Users },
            { id: 'integrity', label: 'Integrity Tests', icon: ShieldCheck },
            { id: 'feedback', label: `Feedback (${openReportsCount} open)`, icon: MessageSquareWarning },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as DevTab)}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === t.id ? 'bg-indigo-600 text-white shadow-aurora' : 'border border-slate-700/70 bg-slate-900/70 text-slate-300 hover:text-white'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: Overview & Security */}
        {tab === 'overview' && (
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="glass-panel rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400"><span>API Status</span><Activity className="h-4 w-4 text-emerald-400" /></div>
                <div className="mt-2 font-display text-xl font-extrabold text-emerald-400">{telemetry?.status || '—'}</div>
                <div className="mt-1 font-mono text-[10px] text-slate-300">Uptime: {telemetry?.uptimeSeconds ?? 0}s · Eval: {String(telemetry?.evalMode ?? false)}</div>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400"><span>PostgreSQL CRDT</span><Database className="h-4 w-4 text-cyan-400" /></div>
                <div className="mt-2 font-display text-xl font-extrabold text-white">{telemetry?.database?.latencyMs ?? '—'} <span className="text-xs font-medium text-slate-400">ms</span></div>
                <div className="mt-1 font-mono text-[10px] text-slate-300">Pending: {telemetry?.database?.pendingYjsUpdates ?? 0} · Snapshots: {telemetry?.counts?.snapshots ?? 0}</div>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400"><span>AI Job Queue</span><Cpu className="h-4 w-4 text-violet-400" /></div>
                <div className="mt-2 font-display text-xl font-extrabold text-violet-300">{telemetry?.counts?.aiCompleted ?? 0} <span className="text-xs font-medium text-slate-400">done</span></div>
                <div className="mt-1 font-mono text-[10px] text-slate-300">Q:{telemetry?.counts?.aiQueued ?? 0} · R:{telemetry?.counts?.aiRunning ?? 0} · F:{telemetry?.counts?.aiFailed ?? 0}</div>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-slate-400"><span>Entities</span><Zap className="h-4 w-4 text-amber-400" /></div>
                <div className="mt-2 font-display text-xl font-extrabold text-white">{telemetry?.counts?.boards ?? 0} <span className="text-xs font-medium text-slate-400">boards</span></div>
                <div className="mt-1 font-mono text-[10px] text-slate-300">Users: {telemetry?.counts?.users ?? 0} · Workspaces: {telemetry?.counts?.workspaces ?? 0}</div>
              </div>
            </div>

            {telemetry?.security && (
              <div className="glass-panel rounded-2xl p-5">
                <div className="mb-3 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-400" /><h2 className="font-display text-sm font-bold text-white">Active Security &amp; Firewall Posture</h2></div>
                <div className="grid grid-cols-1 gap-3 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded-xl bg-slate-900/80 p-3"><div className="text-slate-400">Password Hash</div><div className="mt-1 font-bold text-emerald-300">{telemetry.security.passwordHash}</div></div>
                  <div className="rounded-xl bg-slate-900/80 p-3"><div className="text-slate-400">Data at Rest</div><div className="mt-1 font-bold text-cyan-300">{telemetry.security.auditEncryption}</div></div>
                  <div className="rounded-xl bg-slate-900/80 p-3"><div className="text-slate-400">Rate Firewall</div><div className="mt-1 font-bold text-indigo-300">{telemetry.security.rateLimit}</div></div>
                  <div className="rounded-xl bg-slate-900/80 p-3"><div className="text-slate-400">Brute-Force Guard</div><div className="mt-1 font-bold text-amber-300">{telemetry.security.accountLockout}</div></div>
                  <div className="rounded-xl bg-slate-900/80 p-3"><div className="text-slate-400">OWASP Headers</div><div className="mt-1 font-bold text-emerald-300">Active (CSP/DENY)</div></div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="glass-panel rounded-2xl p-5">
                <h2 className="font-display text-sm font-bold text-white">Realtime CRDT Sync Cluster</h2>
                <div className="mt-3 space-y-2.5">
                  {(telemetry?.syncNodes || []).map((n: any, i: number) => (
                    <div key={i} className="flex items-center justify-between rounded-xl border border-slate-700/60 bg-slate-900/80 px-3.5 py-2.5 font-mono text-xs">
                      <div>
                        <div className="font-bold text-white">{n.instanceId || n.url}</div>
                        <div className="text-[10px] text-slate-400">{n.url} · Rooms: {n.openRooms ?? 0} · Clients: {n.totalConnections ?? 0}</div>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${n.status === 'UP' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                        {n.status} ({n.latencyMs}ms)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5">
                <div className="flex items-center gap-2"><Terminal className="h-4 w-4 text-cyan-300" /><h2 className="font-display text-sm font-bold text-white">Eval Hook Playground</h2></div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={busyEval} onClick={() => void runEvalSession()} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"><Play className="h-3.5 w-3.5" /> Create Eval Session</button>
                  <button type="button" disabled={busyEval || !evalSession} onClick={() => void postEvalSticky()} className="rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-45">POST Live Sticky</button>
                  {evalSession?.board_id && (
                    <button type="button" onClick={() => { localStorage.setItem('mirro_token', evalSession.owner_token); window.location.href = `/boards/${evalSession.board_id}`; }} className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200">Open Board →</button>
                  )}
                </div>
                <pre className="mt-3 max-h-36 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[10px] text-emerald-300">{evalOut || '// Ready'}</pre>
              </div>
            </div>

            {Array.isArray(telemetry?.recentAudits) && telemetry.recentAudits.length > 0 && (
              <div className="glass-panel rounded-2xl p-5">
                <h2 className="font-display text-sm font-bold text-white">Recent Audit Log (Decrypted via AES-256-GCM)</h2>
                <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto font-mono text-[11px]">
                  {telemetry.recentAudits.slice(0, 12).map((a: any) => (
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
        )}

        {/* TAB 2: CRDT & Storage Inspector + One-Click Role Perspective Switcher */}
        {tab === 'crdt' && (
          <div className="mt-6 space-y-5">
            <div className="glass-panel rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-white">One-Click Role Perspective Switcher</h2>
                  <p className="text-xs text-slate-300">
                    Jump into the same live evaluation board as <strong className="text-indigo-300">Owner</strong>, <strong className="text-emerald-300">Editor</strong>, <strong className="text-amber-300">Commenter</strong>, or <strong className="text-slate-200">Viewer</strong> to verify server-enforced RBAC live.
                  </p>
                </div>
                {evalSession?.board_id && (
                  <span className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 font-mono text-[10px] text-indigo-200">
                    Session Board: {String(evalSession.board_id).slice(0, 8)}…
                  </span>
                )}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { role: 'owner' as const, label: 'Owner View', desc: 'Full board, share links & history restore', cls: 'border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200' },
                  { role: 'editor' as const, label: 'Editor View', desc: 'Create/edit objects, AI & comments', cls: 'border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200' },
                  { role: 'commenter' as const, label: 'Commenter View', desc: 'Read canvas, post comments & mentions', cls: 'border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200' },
                  { role: 'viewer' as const, label: 'Viewer View', desc: 'Read-only (writes dropped server-side)', cls: 'border-slate-500/40 bg-slate-700/30 hover:bg-slate-700/50 text-slate-100' },
                ].map((item) => (
                  <button
                    key={item.role}
                    type="button"
                    disabled={busyEval}
                    onClick={() => void openAsRole(item.role)}
                    className={`rounded-xl border p-3.5 text-left transition ${item.cls} disabled:opacity-50`}
                  >
                    <div className="flex items-center justify-between font-display text-xs font-bold text-white">
                      {item.label} <ExternalLink className="h-3.5 w-3.5 opacity-80" />
                    </div>
                    <div className="mt-1 text-[11px] opacity-85">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-white">CRDT Log &amp; Snapshot Compaction Inspector</h2>
                  <p className="text-xs text-slate-300">
                    Pending updates are folded into a single <code className="font-mono">compaction</code> snapshot using <code className="font-mono">pg_advisory_xact_lock</code> directly from Postgres.
                  </p>
                </div>
                <button type="button" onClick={() => void loadCrdtStats()} className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:border-cyan-400">
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh Stats
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 font-mono text-xs sm:grid-cols-3">
                <div className="rounded-xl bg-slate-900/80 p-3">
                  <div className="text-[10px] text-slate-400">Pending yjs_updates Rows</div>
                  <div className="mt-1 text-lg font-bold text-amber-300">{crdtStats?.totalPendingUpdates ?? 0}</div>
                </div>
                <div className="rounded-xl bg-slate-900/80 p-3">
                  <div className="text-[10px] text-slate-400">Total Compaction Bytes</div>
                  <div className="mt-1 text-lg font-bold text-cyan-300">{((crdtStats?.totalSnapshotBytes ?? 0) / 1024).toFixed(1)} KB</div>
                </div>
                <div className="rounded-xl bg-slate-900/80 p-3">
                  <div className="text-[10px] text-slate-400">Exact-Once AI Batches</div>
                  <div className="mt-1 text-lg font-bold text-violet-300">{crdtStats?.totalAiBatches ?? 0}</div>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">Board</th>
                      <th className="px-3 py-2">Pending</th>
                      <th className="px-3 py-2">Snapshot</th>
                      <th className="px-3 py-2">Objects</th>
                      <th className="px-3 py-2">Versions</th>
                      <th className="px-3 py-2">AI Batches</th>
                      <th className="py-2 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {(crdtStats?.boards || []).map((b: any) => (
                      <tr key={b.id} className="hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3">
                          <div className="font-sans text-xs font-semibold text-white">{b.title}</div>
                          <div className="text-[10px] text-slate-400">{String(b.id).slice(0, 8)}…</div>
                        </td>
                        <td className="px-3 py-2 text-amber-300">{b.pendingUpdates}</td>
                        <td className="px-3 py-2 text-cyan-300">{(Number(b.latestSnapshotBytes || 0) / 1024).toFixed(1)} KB ({b.compactionCount})</td>
                        <td className="px-3 py-2 text-slate-200">{b.latestSnapshotObjects}</td>
                        <td className="px-3 py-2 text-slate-200">{b.versionCount}</td>
                        <td className="px-3 py-2 text-violet-300">{b.aiBatchCount}</td>
                        <td className="py-2 pl-3 text-right">
                          <button
                            type="button"
                            disabled={compactingId === b.id}
                            onClick={() => void compactBoard(b.id, b.title)}
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[10px] font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-45"
                          >
                            <Minimize2 className="h-3 w-3" /> {compactingId === b.id ? 'Compacting…' : 'Compact Now'}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {(!crdtStats?.boards || crdtStats.boards.length === 0) && (
                      <tr><td colSpan={7} className="py-6 text-center text-slate-400">No boards persisted yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Heaven4-Style Maintenance, Updates & Lifecycle Control */}
        {tab === 'lifecycle' && (
          <div className="mt-6 space-y-4">
            <div className="glass-panel rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-white">Platform Lifecycle Control</h2>
                  <p className="text-xs text-slate-300">Pause public traffic safely for maintenance, updates, hotfixes, or incidents. <strong className="text-emerald-300">/dev stays unlocked for developers.</strong></p>
                </div>
                {lifecycle.status !== 'ACTIVE' && (
                  <button type="button" disabled={savingLifecycle} onClick={() => void applyLifecycle('ACTIVE')} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500">
                    Resume Platform Online
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {LIFECYCLE_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLifecycle((prev: any) => ({ ...prev, mode: m.id }))}
                    className={`rounded-xl border p-3 text-left transition ${lifecycle.mode === m.id ? m.color : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-slate-500'}`}
                  >
                    <div className="font-display text-xs font-bold text-white">{m.label}</div>
                    <div className="mt-0.5 text-[11px] opacity-85">{m.desc}</div>
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input value={lifecycle.publicTitle || ''} onChange={(e) => setLifecycle((p: any) => ({ ...p, publicTitle: e.target.value }))} placeholder="Custom banner title (optional)" className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
                <input value={lifecycle.resumeEstimate || ''} onChange={(e) => setLifecycle((p: any) => ({ ...p, resumeEstimate: e.target.value }))} placeholder="Estimated resume (e.g. 15 minutes)" className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
              </div>
              <textarea value={lifecycle.publicMessage || ''} onChange={(e) => setLifecycle((p: any) => ({ ...p, publicMessage: e.target.value }))} rows={2} placeholder="Public status message shown to users (optional)" className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />

              <div className="mt-4 flex justify-end">
                <button type="button" disabled={savingLifecycle} onClick={() => void applyLifecycle()} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50">
                  {savingLifecycle ? 'Applying…' : `Apply Mode: ${lifecycle.mode}`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: User Blocking & Unblocking */}
        {tab === 'users' && (
          <div className="mt-6 glass-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-white">User Access &amp; Block / Unblock</h2>
                <p className="text-xs text-slate-300">Blocking revokes active JWT sessions <strong className="text-rose-300">immediately</strong> on the server via <code className="font-mono">JwtAuthFilter</code>.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Default block reason" className="w-56 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white" />
                <button
                  type="button"
                  disabled={cleaningEval}
                  onClick={() => void cleanupEvalData()}
                  className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-45"
                  title="Removes temporary eval boards and qa-*/blk-* test accounts only"
                >
                  {cleaningEval ? 'Cleaning…' : 'Clean QA / Eval Data'}
                </button>
              </div>
            </div>

            <div className="mt-4 max-h-[460px] space-y-2 overflow-y-auto">
              {users.map((u) => (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/60 bg-slate-900/75 px-4 py-2.5 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: u.avatarColor }} />
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-white">
                        {u.displayName}
                        {u.isDeveloper && <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">DEV</span>}
                        {u.isSystem && <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[9px] font-bold text-violet-300">AI</span>}
                        {u.blocked && <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[9px] font-bold text-rose-200">BLOCKED</span>}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400">{u.email}{u.blockedReason ? ` · Reason: ${u.blockedReason}` : ''}</div>
                    </div>
                  </div>
                  {!u.isDeveloper && !u.isSystem && (
                    <button
                      type="button"
                      onClick={() => void toggleBlock(u)}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                        u.blocked ? 'bg-emerald-600 text-white hover:bg-emerald-500' : 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/30'
                      }`}
                    >
                      {u.blocked ? <><Unlock className="h-3.5 w-3.5" /> Unblock</> : <><Ban className="h-3.5 w-3.5" /> Block User</>}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: Live Website Services Integrity Tests */}
        {tab === 'integrity' && (
          <div className="mt-6 glass-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-white">Website Services Integrity Tests</h2>
                <p className="text-xs text-slate-300">Executes real live probes across PostgreSQL, schema tables, Yjs sync nodes, AES-256-GCM, BCrypt-12, AI queue, and feedback storage.</p>
              </div>
              <button type="button" disabled={runningChecks} onClick={() => void runDiagnostics()} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 px-4 py-2 text-xs font-bold text-white hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50">
                <Play className="h-3.5 w-3.5" /> {runningChecks ? 'Running checks…' : 'Run All Integrity Tests'}
              </button>
            </div>

            {integrity && (
              <div className="mt-5 space-y-2.5">
                <div className={`rounded-xl border p-3 font-mono text-xs font-bold ${integrity.overallStatus === 'HEALTHY' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/40 bg-rose-500/10 text-rose-200'}`}>
                  OVERALL: {integrity.overallStatus} — {integrity.passed} / {integrity.total} checks passed ({new Date(integrity.ranAt).toLocaleTimeString()})
                </div>
                {integrity.checks.map((c: any) => (
                  <div key={c.name} className="flex items-center justify-between rounded-xl border border-slate-700/60 bg-slate-900/80 px-4 py-3 text-xs">
                    <div className="flex items-center gap-2.5">
                      {c.status === 'PASS' ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <XCircle className="h-4 w-4 text-rose-400" />}
                      <div>
                        <div className="font-semibold text-white">{c.name}</div>
                        <div className="text-[11px] text-slate-300">{c.detail}</div>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-cyan-300">{c.latencyMs}ms</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: Structured User Feedback & Reports Inbox */}
        {tab === 'feedback' && (
          <div className="mt-6 glass-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-white">User Feedback, Reports &amp; Compliments</h2>
              <div className="flex flex-wrap gap-1.5">
                {['ALL', 'BUG_REPORT', 'COMPLIMENT', 'RECOMMENDATION', 'SECURITY_CONCERN'].map((cat) => (
                  <button key={cat} type="button" onClick={() => setReportFilter(cat)} className={`rounded-lg px-2.5 py-1 text-[10px] font-bold ${reportFilter === cat ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}>
                    {cat.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {filteredReports.length === 0 ? (
                <div className="rounded-xl bg-slate-900/60 py-10 text-center text-xs text-slate-400">No reports in this category yet. Try submitting one using the bottom-left Feedback button!</div>
              ) : (
                filteredReports.map((r) => (
                  <div key={r.id} className="rounded-2xl border border-slate-700/70 bg-slate-900/80 p-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-indigo-500/25 px-2 py-0.5 text-[10px] font-bold text-indigo-200">{r.category}</span>
                          {r.severity && <span className="rounded bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold text-rose-200">{r.severity}</span>}
                          {r.predictedArea && <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">{r.predictedArea}</span>}
                          <span className="font-bold text-white">{r.title}</span>
                        </div>
                        <p className="mt-1.5 text-slate-200">{r.description}</p>
                        <div className="mt-1 font-mono text-[10px] text-slate-400">
                          {r.reporterName || 'Anonymous'} · {new Date(r.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <select value={r.status} onChange={(e) => void updateReportStatus(r.id, e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-white">
                        <option value="OPEN">OPEN</option>
                        <option value="REVIEWING">REVIEWING</option>
                        <option value="RESOLVED">RESOLVED</option>
                        <option value="DISMISSED">DISMISSED</option>
                      </select>
                    </div>
                    {r.screenshotData && (
                      <button type="button" onClick={() => setLightboxImg(r.screenshotData)} className="mt-3 overflow-hidden rounded-xl border border-cyan-500/35">
                        <img src={r.screenshotData} alt="User attached screenshot" className="max-h-36 object-cover" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Screenshot Lightbox */}
      {lightboxImg && (
        <div onClick={() => setLightboxImg(null)} className="fixed inset-0 z-[110] flex cursor-pointer items-center justify-center bg-black/85 p-6 backdrop-blur">
          <img src={lightboxImg} alt="Full screenshot preview" className="max-h-[90vh] max-w-[92vw] rounded-2xl border border-slate-700 shadow-2xl" />
        </div>
      )}
    </AmbientSpotlight>
  );
}
