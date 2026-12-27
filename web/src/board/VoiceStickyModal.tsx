import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Plus, X, Sparkles } from 'lucide-react';
import { STICKY_PALETTE } from '@/lib/contrast';

interface VoiceStickyModalProps {
  onClose: () => void;
  onAddNotes: (texts: string[], color: string) => void;
}

/**
 * Bonus feature: Voice-to-Sticky-Notes!
 * Uses Web Speech API when available with live pulsing waveform orb,
 * plus editable transcript splitting so every browser can also test cleanly.
 */
export function VoiceStickyModal({ onClose, onAddNotes }: VoiceStickyModalProps) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [color, setColor] = useState(STICKY_PALETTE[0].hex);
  const [supported, setSupported] = useState(true);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setSupported(false);
      return;
    }
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (event: any) => {
      let text = '';
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript + ' ';
      }
      setTranscript(text.trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    return () => {
      try {
        rec.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const toggleMic = () => {
    if (!recognitionRef.current) return;
    if (listening) {
      recognitionRef.current.stop();
      setListening(false);
    } else {
      setListening(true);
      try {
        recognitionRef.current.start();
      } catch {
        setListening(false);
      }
    }
  };

  const parsedNotes = transcript
    .split(/[\n.!?]+|,?\s+and\s+then\s+|,\s+also\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-lg rounded-2xl p-5">
        <div className="flex items-center justify-between border-b border-slate-700/60 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-300" />
            <h2 className="font-display text-base font-bold text-white">Voice to Sticky Notes</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="my-5 flex flex-col items-center">
          <button
            type="button"
            disabled={!supported}
            onClick={toggleMic}
            className={`relative flex h-20 w-20 items-center justify-center rounded-full transition ${
              listening
                ? 'bg-gradient-to-br from-rose-500 to-violet-600 shadow-[0_0_36px_rgba(244,63,94,0.65)]'
                : 'bg-gradient-to-br from-indigo-500 to-cyan-500 shadow-aurora hover:scale-105'
            } disabled:opacity-45`}
          >
            {listening && (
              <>
                <span className="absolute inset-0 animate-ping rounded-full bg-rose-400/40" />
                <span className="absolute -inset-2 animate-pulse rounded-full border border-violet-300/40" />
              </>
            )}
            {listening ? <MicOff className="h-8 w-8 text-white" /> : <Mic className="h-8 w-8 text-white" />}
          </button>
          <p className="mt-3 text-xs text-slate-300">
            {supported
              ? listening
                ? 'Listening… speak ideas separated by pauses or sentences'
                : 'Tap the orb to dictate sticky notes live'
              : 'SpeechRecognition unavailable in this browser — type or paste ideas below.'}
          </p>
        </div>

        <textarea
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          rows={4}
          placeholder="Example: Add Redis cache for hot keys. Fix mobile navbar alignment. Automate Playwright E2E in CI."
          className="w-full rounded-xl border border-slate-700 bg-slate-950/90 p-3 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
        />

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {STICKY_PALETTE.map((c) => (
              <button
                key={c.hex}
                type="button"
                onClick={() => setColor(c.hex)}
                style={{ backgroundColor: c.hex }}
                className={`h-6 w-6 rounded-full border-2 transition ${color === c.hex ? 'scale-110 border-white' : 'border-transparent'}`}
                title={c.name}
              />
            ))}
          </div>
          <span className="text-[11px] font-medium text-cyan-300">
            {parsedNotes.length} sticky note{parsedNotes.length === 1 ? '' : 's'} detected
          </span>
        </div>

        {parsedNotes.length > 0 && (
          <div className="mt-3 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl bg-slate-900/70 p-2">
            {parsedNotes.map((t, i) => (
              <span key={i} className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-950" style={{ backgroundColor: color }}>
                {t}
              </span>
            ))}
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800">
            Cancel
          </button>
          <button
            type="button"
            disabled={parsedNotes.length === 0}
            onClick={() => {
              onAddNotes(parsedNotes, color);
              onClose();
            }}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5" /> Drop onto Canvas (1 Undo Step)
          </button>
        </div>
      </div>
    </div>
  );
}

