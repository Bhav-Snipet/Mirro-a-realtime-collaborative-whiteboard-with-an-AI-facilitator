import { useState, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageSquarePlus, Camera, Upload, X, Trash2, Send, Bug, Heart, Lightbulb, Shield } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api';

const CATEGORIES = [
  { id: 'BUG_REPORT', label: 'Bug / Issue', icon: Bug, accent: 'border-rose-500/50 bg-rose-500/15 text-rose-200' },
  { id: 'COMPLIMENT', label: 'Compliment', icon: Heart, accent: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' },
  { id: 'RECOMMENDATION', label: 'Recommendation', icon: Lightbulb, accent: 'border-amber-500/50 bg-amber-500/15 text-amber-200' },
  { id: 'SECURITY_CONCERN', label: 'Security', icon: Shield, accent: 'border-violet-500/50 bg-violet-500/15 text-violet-200' },
] as const;

const PREDICTED_AREAS = [
  'Canvas & Zoom', 'Realtime Sync', 'AI Facilitator', 'Voice Notes',
  'Auth & Roles', 'Text Contrast', 'Export / PDF', 'Performance', 'UI / Layout', 'Other',
];

export function FeedbackLauncher() {
  const location = useLocation();
  const onBoard = location.pathname.startsWith('/boards/');
  const [open, setOpen] = useState(false);
  const [hiddenForCapture, setHiddenForCapture] = useState(false);
  const [category, setCategory] = useState<string>('BUG_REPORT');
  const [severity, setSeverity] = useState<string>('MEDIUM');
  const [predictedArea, setPredictedArea] = useState<string>('Canvas & Zoom');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  /**
   * Hides the feedback modal FIRST so the captured screenshot shows the clean live
   * application screen without the report overlay, then automatically re-opens
   * the modal with the captured preview attached!
   */
  const captureLiveScreen = async () => {
    setHiddenForCapture(true);
    // Allow browser to paint cleanly without the modal in DOM
    await new Promise((r) => setTimeout(r, 220));
    try {
      // 1. Try native screen/tab capture for pixel-exact full UI screenshot
      if (navigator.mediaDevices?.getDisplayMedia) {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { preferCurrentTab: true } as any,
          audio: false,
        });
        const track = stream.getVideoTracks()[0];
        const video = document.createElement('video');
        video.srcObject = stream;
        await video.play();
        await new Promise((r) => setTimeout(r, 120));
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1440 / (video.videoWidth || 1440));
        canvas.width = Math.round((video.videoWidth || 1280) * scale);
        canvas.height = Math.round((video.videoHeight || 720) * scale);
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        track.stop();
        setScreenshot(canvas.toDataURL('image/jpeg', 0.82));
        toast.success('Live screen captured cleanly (without report modal)!');
      } else {
        throw new Error('DisplayMedia unavailable');
      }
    } catch {
      // 2. Graceful fallback: composite live board <canvas> layers directly
      const canvases = document.querySelectorAll('canvas');
      if (canvases.length > 0) {
        const base = canvases[0];
        const out = document.createElement('canvas');
        out.width = base.width;
        out.height = base.height;
        const ctx = out.getContext('2d')!;
        canvases.forEach((c) => {
          try {
            ctx.drawImage(c, 0, 0);
          } catch {
            // Skip tainted canvas
          }
        });
        setScreenshot(out.toDataURL('image/jpeg', 0.82));
        toast.success('Captured live canvas snapshot (without report modal)!');
      } else {
        toast.error('Screen capture cancelled — you can also upload a screenshot file.');
      }
    } finally {
      setHiddenForCapture(false);
    }
  };

  const onFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select a valid image file');
      return;
    }
    if (file.size > 2_000_000) {
      toast.error('Image must be under 2 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setScreenshot(String(reader.result));
    reader.readAsDataURL(file);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error('Please fill in title and details');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post('/feedback', {
        category,
        severity: category === 'BUG_REPORT' || category === 'SECURITY_CONCERN' ? severity : undefined,
        predictedArea,
        title: title.trim(),
        description: description.trim(),
        pageUrl: window.location.href,
        screenshotData: screenshot,
      });
      toast.success(res.data.message || 'Thank you for your feedback!');
      setTitle('');
      setDescription('');
      setScreenshot(null);
      setOpen(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not submit report');
    } finally {
      setBusy(false);
    }
  };

  // Hide completely during live capture so screenshot never includes the report button or modal
  if (hiddenForCapture) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`fixed z-40 flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-slate-900/95 px-3 py-1.5 text-xs font-semibold text-cyan-200 shadow-lg backdrop-blur transition hover:scale-105 hover:border-cyan-300 ${
          onBoard ? 'bottom-3 left-[192px]' : 'bottom-4 left-4'
        }`}
      >
        <MessageSquarePlus className="h-3.5 w-3.5" /> Feedback / Report
      </button>

      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="glass-panel max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl p-6">
            <div className="flex items-center justify-between border-b border-slate-700/60 pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Feedback &amp; Issue Report</h2>
                <p className="text-[11px] text-slate-300">Share bugs, compliments, or recommendations — with optional live screenshot.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={submit} className="mt-4 space-y-4">
              {/* Structured Category Selector */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-[11px] font-semibold transition ${
                      category === c.id ? c.accent : 'border-slate-700/70 bg-slate-900/60 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <c.icon className="h-4 w-4" />
                    {c.label}
                  </button>
                ))}
              </div>

              {/* Severity & Predicted Area */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-200">Predicted Area</label>
                  <select
                    value={predictedArea}
                    onChange={(e) => setPredictedArea(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    {PREDICTED_AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                {(category === 'BUG_REPORT' || category === 'SECURITY_CONCERN') && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-200">Severity</label>
                    <select
                      value={severity}
                      onChange={(e) => setSeverity(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="LOW">Low — Minor polish</option>
                      <option value="MEDIUM">Medium — Noticeable friction</option>
                      <option value="HIGH">High — Feature blocked</option>
                      <option value="CRITICAL">Critical — Crash / Data / Security</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-200">Summary Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    category === 'COMPLIMENT' ? 'What did you love about Mirro?'
                    : category === 'RECOMMENDATION' ? 'What feature should we build next?'
                    : 'Short description of the issue…'
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-200">Details</label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Steps to reproduce, predicted impact, or full feedback…"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {/* Screenshot Capture & Upload */}
              <div className="rounded-2xl border border-slate-700/70 bg-slate-900/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">Screenshot (Optional)</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void captureLiveScreen()}
                      className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-500"
                    >
                      <Camera className="h-3.5 w-3.5" /> Capture Screen
                    </button>
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
                    >
                      <Upload className="h-3.5 w-3.5" /> Upload
                    </button>
                    <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFileUpload} />
                  </div>
                </div>
                <p className="mt-1 text-[10px] text-slate-400">
                  Clicking <strong>Capture Screen</strong> automatically hides this modal, snaps your clean live screen, and re-opens with it attached.
                </p>

                {screenshot && (
                  <div className="relative mt-3 overflow-hidden rounded-xl border border-cyan-500/40">
                    <img src={screenshot} alt="Captured screen preview" className="max-h-48 w-full object-contain bg-slate-950" />
                    <button
                      type="button"
                      onClick={() => setScreenshot(null)}
                      className="absolute right-2 top-2 rounded-lg bg-black/75 p-1.5 text-rose-300 hover:bg-rose-600 hover:text-white"
                      title="Remove screenshot"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-5 py-2 text-xs font-bold text-white hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> {busy ? 'Submitting…' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
