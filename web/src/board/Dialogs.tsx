import { useEffect, useState } from 'react';
import { Download, LayoutTemplate, Share2, Copy, Trash2, X, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { BoardObject, CanvasTheme } from '@/types';
import { BOARD_TEMPLATES, BoardTemplate } from './templates';
import { exportBoardPdf, generateSvg, renderBoardToDataUrl, triggerDownload } from './export';
import { api } from '@/lib/api';

export function ExportDialog({
  objects,
  title,
  theme,
  onClose,
}: {
  objects: BoardObject[];
  title: string;
  theme: CanvasTheme;
  onClose: () => void;
}) {
  const [scale, setScale] = useState(2);
  const [transparent, setTransparent] = useState(false);
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'mirro-board';

  const doPng = async () => {
    const res = await renderBoardToDataUrl(objects, theme, scale, transparent);
    triggerDownload(res.dataUrl, `${slug}-${scale}x.png`);
    toast.success(`Exported PNG (${res.width}×${res.height})`);
  };

  const doSvg = () => {
    const svg = generateSvg(objects, theme);
    triggerDownload(new Blob([svg], { type: 'image/svg+xml' }), `${slug}.svg`);
    toast.success('Exported XSS-safe vector SVG');
  };

  const doPdf = async () => {
    const blob = await exportBoardPdf(objects, theme, title);
    triggerDownload(blob, `${slug}.pdf`);
    toast.success('Exported PDF');
  };

  const doJson = () => {
    const blob = new Blob([JSON.stringify({ title, exportedAt: new Date().toISOString(), objects }, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `${slug}.json`);
    toast.success('Exported JSON board backup');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-md rounded-2xl p-5">
        <div className="flex items-center justify-between border-b border-slate-700/60 pb-3">
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 text-cyan-300" />
            <h2 className="font-display text-base font-bold text-white">Export Board</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-2.5 text-xs text-slate-300">Rendered 100% locally in your browser — nothing leaves your device. ({objects.length} objects)</p>

        <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-900/80 px-3 py-2.5 text-xs">
          <span className="font-medium text-slate-200">PNG Resolution</span>
          <div className="flex gap-1">
            {[1, 2, 3].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold ${scale === s ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>

        <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900/60 px-3 py-2 text-xs text-slate-200">
          <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} className="rounded accent-indigo-500" />
          Transparent PNG background
        </label>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => void doPng()} className="rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500">Download PNG</button>
          <button type="button" onClick={doSvg} className="rounded-xl bg-violet-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-violet-500">Download SVG</button>
          <button type="button" onClick={() => void doPdf()} className="rounded-xl bg-cyan-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500">Download PDF</button>
          <button type="button" onClick={doJson} className="rounded-xl border border-slate-600 bg-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-100 hover:bg-slate-700">JSON Backup</button>
        </div>
      </div>
    </div>
  );
}

export function TemplatesDialog({
  onSelect,
  onClose,
}: {
  onSelect: (template: BoardTemplate) => void;
  onClose: () => void;
}) {
  const categories = ['All', ...Array.from(new Set(BOARD_TEMPLATES.map((t) => t.category)))];
  const [activeCat, setActiveCat] = useState('All');
  const visible = activeCat === 'All' ? BOARD_TEMPLATES : BOARD_TEMPLATES.filter((t) => t.category === activeCat);

  const renderPreview = (t: BoardTemplate) => {
    const shapes = t.items.filter((i) => i.type !== 'connector' && i.type !== 'text');
    if (shapes.length === 0) return null;
    const minX = Math.min(...shapes.map((s) => s.x));
    const minY = Math.min(...shapes.map((s) => s.y));
    const maxX = Math.max(...shapes.map((s) => s.x + s.w));
    const maxY = Math.max(...shapes.map((s) => s.y + s.h));
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    return (
      <svg viewBox={`${minX - 16} ${minY - 16} ${w + 32} ${h + 32}`} className="mb-2.5 h-20 w-full rounded-lg border border-slate-800 bg-[#0B1120]">
        {shapes.map((s) => (
          s.type === 'ellipse'
            ? <ellipse key={s.key} cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2} fill={s.color} opacity={0.9} />
            : <rect key={s.key} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.type === 'frame' ? 14 : 8} fill={s.color} stroke={s.type === 'frame' ? t.accent : 'none'} strokeWidth={s.type === 'frame' ? 8 : 0} strokeDasharray={s.type === 'frame' ? '22 14' : undefined} opacity={s.type === 'frame' ? 0.55 : 0.92} />
        ))}
      </svg>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-panel flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl p-5">
        <div className="flex items-center justify-between border-b border-slate-700/60 pb-3">
          <div className="flex items-center gap-2">
            <LayoutTemplate className="h-4 w-4 text-emerald-300" />
            <h2 className="font-display text-base font-bold text-white">Board Templates ({BOARD_TEMPLATES.length})</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"><X className="h-4 w-4" /></button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCat(cat)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                activeCat === cat ? 'bg-indigo-600 text-white' : 'border border-slate-700 bg-slate-900/70 text-slate-300 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
          {visible.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => { onSelect(t); onClose(); }}
              className="group rounded-xl border border-slate-700/70 bg-slate-900/80 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-indigo-400/60 hover:bg-slate-800/80"
            >
              {renderPreview(t)}
              <div className="flex items-center justify-between">
                <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-950" style={{ backgroundColor: t.accent }}>
                  {t.category}
                </span>
                <span className="text-[10px] text-slate-400">{t.items.length} objects</span>
              </div>
              <h3 className="mt-2 font-display text-sm font-bold text-white group-hover:text-indigo-200">{t.name}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{t.description}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ShareDialog({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const [role, setRole] = useState<'EDITOR' | 'COMMENTER' | 'VIEWER'>('EDITOR');
  const [links, setLinks] = useState<any[]>([]);
  const [freshUrl, setFreshUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadLinks = async () => {
    try {
      const res = await api.get(`/boards/${boardId}/share-links`);
      setLinks(res.data.shareLinks || []);
    } catch {
      // Ignore if non-owner
    }
  };

  useEffect(() => {
    void loadLinks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  const createLink = async () => {
    try {
      const res = await api.post(`/boards/${boardId}/share-links`, { role, expiresInDays: 14 });
      const url = `${window.location.origin}${res.data.joinPath}`;
      setFreshUrl(url);
      void loadLinks();
      toast.success('Share link created');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Owner role required');
    }
  };

  const revoke = async (id: string) => {
    await api.delete(`/boards/${boardId}/share-links/${id}`);
    void loadLinks();
    toast.success('Link revoked');
  };

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-md rounded-2xl p-5">
        <div className="flex items-center justify-between border-b border-slate-700/60 pb-3">
          <div className="flex items-center gap-2">
            <Share2 className="h-4 w-4 text-indigo-300" />
            <h2 className="font-display text-base font-bold text-white">Share Board</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"><X className="h-4 w-4" /></button>
        </div>

        <div className="mt-4 flex gap-2">
          <select value={role} onChange={(e) => setRole(e.target.value as any)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
            <option value="EDITOR">Editor (can edit &amp; AI)</option>
            <option value="COMMENTER">Commenter</option>
            <option value="VIEWER">Viewer (read-only)</option>
          </select>
          <button type="button" onClick={() => void createLink()} className="flex-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500">
            Generate Link
          </button>
        </div>

        {freshUrl && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs">
            <input readOnly value={freshUrl} className="flex-1 bg-transparent font-mono text-[11px] text-emerald-200 focus:outline-none" />
            <button type="button" onClick={() => void copy(freshUrl)} className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        )}

        <div className="mt-4 max-h-48 space-y-1.5 overflow-y-auto">
          {links.map((l) => (
            <div key={l.id} className="flex items-center justify-between rounded-xl bg-slate-900/80 px-3 py-2 text-xs">
              <div>
                <span className="font-semibold text-white">{l.role}</span>
                <span className="ml-2 font-mono text-[10px] text-slate-400">{l.tokenPreview} · {l.useCount} uses</span>
                {l.revoked && <span className="ml-2 rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] text-rose-300">REVOKED</span>}
              </div>
              {!l.revoked && (
                <button type="button" onClick={() => void revoke(l.id)} className="text-slate-400 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

