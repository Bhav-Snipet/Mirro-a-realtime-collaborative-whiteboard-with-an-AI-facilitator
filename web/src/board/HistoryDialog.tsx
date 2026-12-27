import { useEffect, useState } from 'react';
import { History, RotateCcw, Save, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api';
import { VersionDto } from '@/types';

interface HistoryDialogProps {
  boardId: string;
  canEdit: boolean;
  onClose: () => void;
}

export function HistoryDialog({ boardId, canEdit, onClose }: HistoryDialogProps) {
  const [versions, setVersions] = useState<VersionDto[]>([]);
  const [label, setLabel] = useState('');
  const [preview, setPreview] = useState<{ snapshotId: string; addCount: number; updateCount: number; removeCount: number; label: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await api.get(`/boards/${boardId}/versions`);
      setVersions(res.data.versions || []);
    } catch {
      toast.error('Could not load version history');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  const saveCheckpoint = async () => {
    setBusy(true);
    try {
      await api.post(`/boards/${boardId}/versions`, { label: label.trim() || 'Named checkpoint' });
      setLabel('');
      toast.success('Version checkpoint saved');
      void load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not save version');
    } finally {
      setBusy(false);
    }
  };

  const inspectPreview = async (snapshotId: string) => {
    try {
      const res = await api.get(`/boards/${boardId}/versions/${snapshotId}/preview`);
      setPreview(res.data);
    } catch {
      toast.error('Preview failed (ensure sync server is running)');
    }
  };

  const restore = async (snapshotId: string) => {
    setBusy(true);
    try {
      const res = await api.post(`/boards/${boardId}/versions/${snapshotId}/restore`);
      toast.success(`Restored live (+${res.data.added} / ~${res.data.updated} / -${res.data.removed}). Safety backup saved!`);
      setPreview(null);
      void load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Restore failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-xl rounded-2xl p-5">
        <div className="flex items-center justify-between border-b border-slate-700/60 pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-300" />
            <h2 className="font-display text-base font-bold text-white">Version History &amp; Restore</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2.5 text-[11px] text-slate-300">
          CRDT-safe restore applies the snapshot diff as a <strong className="text-white">new forward edit</strong> and always saves a <strong className="text-indigo-300">"Before restore"</strong> safety snapshot first.
        </p>

        {canEdit && (
          <div className="mt-3 flex gap-2">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Checkpoint label (e.g. Pre-demo review)"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveCheckpoint()}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> Save Version
            </button>
          </div>
        )}

        {preview && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
            <div className="text-amber-100">
              Preview <strong>{preview.label}</strong>: +{preview.addCount} restore · ~{preview.updateCount} revert · −{preview.removeCount} remove
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void restore(preview.snapshotId)}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              Confirm Restore
            </button>
          </div>
        )}

        <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
          {versions.length === 0 ? (
            <div className="rounded-xl bg-slate-900/60 py-8 text-center text-xs text-slate-400">
              No saved versions yet. Save a checkpoint above!
            </div>
          ) : (
            versions.map((v) => (
              <div key={v.id} className="flex items-center justify-between rounded-xl border border-slate-700/60 bg-slate-900/80 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-white">{v.label || 'Checkpoint'}</div>
                  <div className="text-[10px] text-slate-400">
                    {v.createdByName} · {v.objectCount} objects · {(v.sizeBytes / 1024).toFixed(1)} KB · {new Date(v.createdAt).toLocaleString()}
                  </div>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => void inspectPreview(v.id)}
                    className="flex items-center gap-1 rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3 w-3" /> Preview &amp; Restore
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

