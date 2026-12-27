import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Loader2, Sparkles, ShieldCheck, Layers, Cpu, Mic, Zap, Download, Play, Eye, EyeOff, Check, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { AmbientSpotlight } from '@/components/AmbientSpotlight';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const { login, register, setSessionToken } = useAuth();
  const navigate = useNavigate();
  const [demoBusy, setDemoBusy] = useState(false);

  const launchInstantDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await api.post('/eval/session');
      await setSessionToken(res.data.owner_token);
      toast.success('Instant live demo board ready!');
      navigate(`/boards/${res.data.board_id}?template=system-design`);
    } catch {
      toast.error('Create a free account on the right to enter (EVAL_MODE disabled).');
    } finally {
      setDemoBusy(false);
    }
  };

  const pwdChecks = [
    { ok: password.length >= 8, label: '8+ characters' },
    { ok: /[A-Z]/.test(password), label: 'Uppercase letter' },
    { ok: /[a-z]/.test(password), label: 'Lowercase letter' },
    { ok: /\d/.test(password), label: 'Number' },
    { ok: /[^A-Za-z0-9]/.test(password), label: 'Special symbol' },
  ];
  const pwdScore = pwdChecks.filter((c) => c.ok).length;
  const nameValid = /^[A-Za-z0-9 .,'_-]{2,80}$/.test(displayName.trim());
  const passwordsMatch = confirmPassword === password && confirmPassword.length > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'register') {
      if (!nameValid) {
        toast.error("Display name must be 2–80 characters (letters, numbers, spaces, -, _, ').");
        return;
      }
      if (pwdScore < 5) {
        toast.error('Please satisfy all password strength requirements.');
        return;
      }
      if (!passwordsMatch) {
        toast.error('Passwords do not match.');
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        toast.success('Welcome back to Mirro Studio');
      } else {
        await register(displayName.trim(), email.trim().toLowerCase(), password);
        toast.success('Account created! Starter board ready.');
      }
      navigate('/dashboard');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AmbientSpotlight className="min-h-screen w-full">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col items-center justify-center gap-12 px-6 py-10 lg:flex-row">
        {/* Left: Value Story */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-xl text-center lg:text-left"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-1.5 text-xs font-semibold text-indigo-200">
            <Sparkles className="h-3.5 w-3.5 text-cyan-300" /> Realtime CRDT Whiteboard · AI Facilitator
          </div>
          <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl">
            Think spatially.{' '}
            <span className="bg-gradient-to-r from-indigo-400 via-violet-300 to-cyan-300 bg-clip-text text-transparent">
              Merge effortlessly.
            </span>
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-300">
            An infinite collaborative canvas powered by Yjs CRDTs, dual-layer R-Tree rendering for 2,000+ objects, offline-first editing, voice-to-sticky capture, and an async AI facilitator whose edits stay undoable for everyone.
          </p>

          <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              { icon: Layers, title: 'Zero Conflicts', desc: 'Yjs CRDT + Redis cluster' },
              { icon: Cpu, title: 'AI Facilitator', desc: 'Diagrams, cluster & summary' },
              { icon: ShieldCheck, title: 'Server RBAC', desc: 'Owner, Editor, Comment, View' },
              { icon: Mic, title: 'Voice to Notes', desc: 'Dictate sticky notes live' },
              { icon: Zap, title: '2,000+ Objects', desc: 'R-Tree culled canvas FPS' },
              { icon: Download, title: 'Export & History', desc: 'PNG, SVG, PDF & restore' },
            ].map((f) => (
              <div key={f.title} className="rounded-2xl border border-slate-700/60 bg-slate-900/65 p-3 text-left backdrop-blur transition hover:border-indigo-400/50">
                <f.icon className="h-4 w-4 text-cyan-300" />
                <div className="mt-1.5 font-display text-xs font-bold text-white">{f.title}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-slate-300">{f.desc}</div>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <button
              type="button"
              disabled={demoBusy}
              onClick={() => void launchInstantDemo()}
              className="flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-2.5 text-xs font-bold text-cyan-100 shadow-lg transition hover:scale-[1.02] hover:bg-cyan-500/25 disabled:opacity-50"
            >
              {demoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Try Live Demo Board (No Signup)
            </button>
            <button
              type="button"
              onClick={() => navigate('/dev')}
              className="rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-400/60 hover:text-white"
            >
              Open Dev Observatory →
            </button>
          </div>
        </motion.div>

        {/* Right: Auth Card */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="glass-panel w-full max-w-md rounded-3xl p-7"
        >
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 shadow-aurora">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="8.5" y="14" width="7" height="7" rx="1.5" />
                <path d="M6.5 10v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" />
              </svg>
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">Mirro Studio</h2>
              <p className="text-xs text-slate-300">{mode === 'login' ? 'Sign in to your workspace' : 'Create a free studio account'}</p>
            </div>
          </div>

          <div className="mb-5 grid grid-cols-2 rounded-xl border border-slate-700/70 bg-slate-950/70 p-1">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${mode === 'login' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${mode === 'register' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'}`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={submit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-200">Display Name</label>
                <input
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-200">Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-200">Password</label>
              <div className="relative">
                <input
                  required
                  type={showPwd ? 'text' : 'password'}
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Strong password (8+ chars)' : 'Enter your password'}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 pr-10 text-sm text-white focus:border-indigo-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Toggle password visibility"
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {mode === 'register' && password.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex h-1.5 gap-1 overflow-hidden rounded-full bg-slate-800">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div
                        key={i}
                        className={`flex-1 transition-all ${
                          i <= pwdScore
                            ? pwdScore <= 2 ? 'bg-rose-500' : pwdScore <= 4 ? 'bg-amber-400' : 'bg-emerald-400'
                            : 'bg-slate-800'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    {pwdChecks.map((c) => (
                      <span key={c.label} className={`flex items-center gap-1 ${c.ok ? 'text-emerald-300' : 'text-slate-400'}`}>
                        {c.ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />} {c.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-200">Confirm Password</label>
                <input
                  required
                  type={showPwd ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className={`w-full rounded-xl border bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:outline-none ${
                    confirmPassword.length === 0
                      ? 'border-slate-700 focus:border-indigo-400'
                      : passwordsMatch
                        ? 'border-emerald-500/70'
                        : 'border-rose-500/70'
                  }`}
                />
                {confirmPassword.length > 0 && !passwordsMatch && (
                  <p className="mt-1 text-[11px] text-rose-300">Passwords do not match</p>
                )}
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-aurora transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : (
                <>
                  {mode === 'login' ? 'Enter Studio' : 'Create Studio Account'}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-5 text-center text-[11px] text-slate-400">
            Open signup for evaluators — no email confirmation required. Use any email &amp; password to test all roles.
          </p>
        </motion.div>
      </div>
    </AmbientSpotlight>
  );
}

