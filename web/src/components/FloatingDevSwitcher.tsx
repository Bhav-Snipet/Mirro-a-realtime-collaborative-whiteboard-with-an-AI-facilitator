import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Code2, Activity, Terminal, ArrowRight, X, Sparkles, Layers } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';

/**
 * Heaven4-inspired floating Dev Control Switcher.
 * Gives reviewers & interviewers 1-click access to the Dev Observatory (/dev).
 * Hidden inside /boards/:id so it never overlaps the AI Panel, Comments, or Minimap.
 */
export function FloatingDevSwitcher() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const devEnabled = (import.meta.env.VITE_DEV_MODE ?? 'true') !== 'false';
  if (!devEnabled || location.pathname.startsWith('/boards/')) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            className="glass-panel w-64 rounded-2xl p-3 text-left"
          >
            <div className="mb-2 flex items-center justify-between border-b border-slate-700/60 pb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                <Code2 className="h-3.5 w-3.5" /> Dev Control
              </div>
              <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/dev');
              }}
              className="flex w-full items-center justify-between rounded-xl bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
            >
              <span className="flex items-center gap-2"><Activity className="h-3.5 w-3.5" /> Dev Observatory</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/dev?tab=crdt');
              }}
              className="mt-1.5 flex w-full items-center justify-between rounded-xl bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <span className="flex items-center gap-2"><Layers className="h-3.5 w-3.5" /> CRDT &amp; Role Switcher</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/dashboard');
              }}
              className="mt-1.5 flex w-full items-center justify-between rounded-xl bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700/80"
            >
              <span className="flex items-center gap-2"><Sparkles className="h-3.5 w-3.5 text-cyan-300" /> Workspace Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <div className="mt-2 rounded-lg bg-slate-900/90 px-2.5 py-2 font-mono text-[10px] text-slate-300">
              <div className="flex items-center gap-1 text-emerald-400"><Terminal className="h-3 w-3" /> API :8090 · WS :4001/4002</div>
              <div className="mt-0.5 text-slate-400">Dual-layer Canvas · R-Tree · Yjs</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-indigo-400/40 bg-slate-900/95 px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-aurora backdrop-blur transition hover:scale-105 hover:border-indigo-300 hover:bg-slate-800"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
        Dev Mode
      </button>
    </div>
  );
}

