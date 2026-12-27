import { useEffect, useState } from 'react';
import { Sparkles, Network, Layers, FileText, ShieldAlert, Loader2, Undo2, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api';
import { AiJobDto } from '@/types';

interface AiPanelProps {
  boardId: string;
  selectedIds: string[];
  canEdit: boolean;
  onClose: () => void;
  onUndoAiBatch: (jobId: string) => void;
  onCritiqueChanged: () => void;
  onRunningChange: (running: boolean) => void;
}

export function AiPanel({
  boardId,
  selectedIds,
  canEdit,
  onClose,
  onUndoAiBatch,
  onCritiqueChanged,
  onRunningChange,
}: AiPanelProps) {
  const [prompt, setPrompt] = useState('Draw the architecture of a URL shortener');
  const [focus, setFocus] = useState('scalability and reliability');
  const [jobs, setJobs] = useState<AiJobDto[]>([]);
  const [submitting, setSubmitting] = useState<string | null>(null);

  const loadJobs = async () => {
    try {
      const res = await api.get(`/boards/${boardId}/ai/jobs`);
      const list = (res.data.jobs || []) as AiJobDto[];
      setJobs(list);
      const anyActive = list.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
      onRunningChange(anyActive);
    } catch {
      // Ignore transient offline errors
    }
  };

  useEffect(() => {
    void loadJobs();
    const id = window.setInterval(() => void loadJobs(), 1600);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  const enqueue = async (kind: AiJobDto['kind'], params: Record<string, unknown>) => {
    if (!canEdit) {
      toast.error('Editor or Owner role required to run AI actions');
      return;
    }
    setSubmitting(kind);
    try {
      await api.post(`/boards/${boardId}/ai/jobs`, { kind, params });
      toast.success(`AI ${kind.toLowerCase()} job queued`);
      void loadJobs();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to queue AI job');
    } finally {
      setSubmitting(null);
    }
  };

  const removeCritique = async (jobId: string) => {
    try {
      const res = await api.delete(`/boards/${boardId}/ai-critique/${jobId}/comments`);
      const t = res.data.deletedThreads ?? 0;
      const r = res.data.deletedReplies ?? 0;
      toast.success(`Removed ${t} AI comment${t === 1 ? '' : 's'}${r > 0 ? ` and ${r} repl${r === 1 ? 'y' : 'ies'}` : ''}`);
      onCritiqueChanged();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not remove AI comments');
    }
  };

  return (
    <aside className="glass-panel flex h-full w-80 shrink-0 flex-col border-l border-slate-700/70">
      <div className="flex items-center justify-between border-b border-slate-700/60 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-white shadow-ai-glow">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-white">AI Facilitator</h2>
            <p className="text-[10px] text-cyan-300">Synced CRDT · Undoable</p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-[11px] leading-relaxed text-cyan-100">
          Works with zero keys via our built-in deterministic engine (clearly badged on each result). Add <code className="font-mono text-cyan-300">GEMINI_API_KEY</code>, <code className="font-mono text-cyan-300">ANTHROPIC_API_KEY</code>, or <code className="font-mono text-cyan-300">OPENAI_API_KEY</code> for LLM mode.
        </div>

        {/* 1. Cluster Stickies */}
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Layers className="h-3.5 w-3.5 text-emerald-400" /> Cluster Sticky Notes
          </div>
          <p className="mt-1 text-[11px] text-slate-300">
            {selectedIds.length > 0
              ? `Clusters your ${selectedIds.length} selected item(s) into themed frames.`
              : 'Clusters all sticky notes on the board into labelled themes.'}
          </p>
          <button
            type="button"
            disabled={!canEdit || submitting !== null}
            onClick={() => enqueue('CLUSTER', { selectedIds })}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600/90 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-45"
          >
            {submitting === 'CLUSTER' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Layers className="h-3.5 w-3.5" />}
            Cluster Notes
          </button>
        </div>

        {/* 2. Text to Diagram */}
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Network className="h-3.5 w-3.5 text-indigo-400" /> Text to Diagram
          </div>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="e.g. draw the architecture of a URL shortener"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
          />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {['URL shortener', 'Chat app', 'E-commerce', 'Video streaming', 'CI/CD pipeline', 'Auth flow'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setPrompt(`Draw the architecture of a ${chip}`)}
                className="rounded-md border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-200 hover:border-indigo-400 hover:text-white"
              >
                {chip}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!canEdit || submitting !== null || !prompt.trim()}
            onClick={() => enqueue('DIAGRAM', { prompt })}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-45"
          >
            {submitting === 'DIAGRAM' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Network className="h-3.5 w-3.5" />}
            Generate Diagram
          </button>
        </div>

        {/* 3. Summary + Action Items */}
        <div className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <FileText className="h-3.5 w-3.5 text-cyan-400" /> Board Summary
          </div>
          <p className="mt-1 text-[11px] text-slate-300">
            Creates an editable summary &amp; action-items frame on the canvas.
          </p>
          <button
            type="button"
            disabled={!canEdit || submitting !== null}
            onClick={() => enqueue('SUMMARY', {})}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-600/90 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-45"
          >
            {submitting === 'SUMMARY' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
            Summarise Board
          </button>
        </div>

        {/* 4. Bonus: Critique My System Design */}
        <div className="rounded-xl border border-violet-500/35 bg-violet-950/25 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-violet-200">
            <ShieldAlert className="h-3.5 w-3.5 text-violet-300" /> Critique System Design
          </div>
          <input
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Focus: scalability, security..."
            className="mt-2 w-full rounded-lg border border-violet-500/30 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 focus:border-violet-400 focus:outline-none"
          />
          <button
            type="button"
            disabled={!canEdit || submitting !== null}
            onClick={() => enqueue('CRITIQUE', { focus })}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-45"
          >
            {submitting === 'CRITIQUE' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5" />}
            Review &amp; Leave Comments
          </button>
        </div>

        {/* Job History & Progress */}
        <div className="pt-1">
          <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Recent AI Jobs</h3>
          {jobs.length === 0 ? (
            <p className="text-[11px] text-slate-400">No AI jobs yet. Run any facilitator action above.</p>
          ) : (
            <div className="space-y-2">
              {jobs.slice(0, 8).map((j) => (
                <div key={j.id} className="rounded-xl border border-slate-700/60 bg-slate-900/80 p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{j.kind}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        j.status === 'COMPLETED'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : j.status === 'FAILED'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-indigo-500/20 text-indigo-300'
                      }`}
                    >
                      {j.status}
                    </span>
                  </div>
                  {(j.status === 'QUEUED' || j.status === 'RUNNING') && (
                    <div className="mt-1.5">
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all" style={{ width: `${Math.max(8, j.progress)}%` }} />
                      </div>
                      <p className="mt-1 text-[10px] text-slate-300">{j.progressMessage}</p>
                    </div>
                  )}
                  {j.engine && (
                    <p className="mt-1 font-mono text-[10px] text-cyan-300">Engine: {j.engine}</p>
                  )}
                  {j.errorMessage && <p className="mt-1 text-[10px] text-rose-300">{j.errorMessage}</p>}
                  {j.status === 'COMPLETED' && (
                    <div className="mt-2 flex gap-1.5">
                      {j.kind !== 'CRITIQUE' ? (
                        <button
                          type="button"
                          onClick={() => onUndoAiBatch(j.id)}
                          className="flex items-center gap-1 rounded-md border border-slate-600 bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-100 hover:bg-slate-700"
                        >
                          <Undo2 className="h-3 w-3" /> Undo Batch
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void removeCritique(j.id)}
                          className="flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/25"
                        >
                          <Trash2 className="h-3 w-3" /> Remove Comments
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

