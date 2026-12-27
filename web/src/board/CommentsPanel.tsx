import { useEffect, useState } from 'react';
import { MessageSquare, CheckCircle2, Send, Trash2, Sparkles, X, CornerDownRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api';
import { CommentDto, UserInfo } from '@/types';

interface CommentsPanelProps {
  boardId: string;
  selectedObjectId: string | null;
  canComment: boolean;
  isOwner: boolean;
  currentUserId: string;
  commentsRev: number;
  onClose: () => void;
  onFocusObject: (objectId: string) => void;
}

export function CommentsPanel({
  boardId,
  selectedObjectId,
  canComment,
  isOwner,
  currentUserId,
  commentsRev,
  onClose,
  onFocusObject,
}: CommentsPanelProps) {
  const [threads, setThreads] = useState<CommentDto[]>([]);
  const [participants, setParticipants] = useState<Array<UserInfo & { role: string }>>([]);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [showMentions, setShowMentions] = useState(false);

  const load = async () => {
    try {
      const [cRes, pRes] = await Promise.all([
        api.get(`/boards/${boardId}/comments`),
        api.get(`/boards/${boardId}/participants`),
      ]);
      setThreads(cRes.data.threads || []);
      setParticipants(pRes.data.participants || []);
    } catch {
      // Ignore while offline
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, commentsRev]);

  const submitRoot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    try {
      await api.post(`/boards/${boardId}/comments`, {
        anchorObjectId: selectedObjectId || undefined,
        anchorX: selectedObjectId ? undefined : 180,
        anchorY: selectedObjectId ? undefined : 160,
        body: body.trim(),
      });
      setBody('');
      setShowMentions(false);
      void load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not post comment');
    }
  };

  const submitReply = async (parentId: string) => {
    if (!replyBody.trim()) return;
    try {
      await api.post(`/boards/${boardId}/comments`, { parentId, body: replyBody.trim() });
      setReplyBody('');
      setReplyTo(null);
      void load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not post reply');
    }
  };

  const toggleResolve = async (c: CommentDto) => {
    try {
      await api.patch(`/boards/${boardId}/comments/${c.id}`, { resolved: !c.resolved });
      void load();
    } catch {
      toast.error('Failed to update thread status');
    }
  };

  const removeComment = async (id: string) => {
    try {
      await api.delete(`/boards/${boardId}/comments/${id}`);
      void load();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Cannot delete comment');
    }
  };

  const insertMention = (name: string) => {
    const clean = name.replace(/\s+/g, '');
    setBody((prev) => `${prev.replace(/@\w*$/, '')}@${clean} `);
    setShowMentions(false);
  };

  return (
    <aside className="glass-panel flex h-full w-80 shrink-0 flex-col border-l border-slate-700/70">
      <div className="flex items-center justify-between border-b border-slate-700/60 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-indigo-300" />
          <h2 className="font-display text-sm font-bold text-white">Comments ({threads.length})</h2>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      {canComment && (
        <form onSubmit={submitRoot} className="relative border-b border-slate-700/60 p-3">
          <div className="mb-1.5 text-[10px] font-medium text-slate-400">
            {selectedObjectId ? `Pinned to selected object (${selectedObjectId.slice(0, 10)})` : 'Pinned to board canvas · type @ to mention'}
          </div>
          <textarea
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              setShowMentions(/@\w*$/.test(e.target.value));
            }}
            rows={2}
            placeholder="Write a comment or @mention…"
            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 p-2 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
          />
          {showMentions && participants.length > 0 && (
            <div className="absolute left-3 right-3 z-20 mt-1 max-h-32 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-xl">
              {participants.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => insertMention(p.displayName)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-200 hover:bg-indigo-500/20"
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.avatarColor }} />
                  <span className="font-medium">{p.displayName}</span>
                  <span className="ml-auto text-[10px] text-slate-400">{p.role}</span>
                </button>
              ))}
            </div>
          )}
          <div className="mt-2 flex justify-end">
            <button
              type="submit"
              disabled={!body.trim()}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              <Send className="h-3 w-3" /> Post
            </button>
          </div>
        </form>
      )}

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {threads.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">No comments yet. Select a shape or run AI Design Critique.</p>
        ) : (
          threads.map((t) => (
            <div
              key={t.id}
              className={`rounded-xl border p-3 text-xs ${
                t.resolved
                  ? 'border-emerald-500/25 bg-emerald-950/15 opacity-75'
                  : t.author?.isSystem
                    ? 'border-violet-500/40 bg-violet-950/20'
                    : 'border-slate-700/70 bg-slate-900/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-white"
                    style={{ backgroundColor: t.author?.avatarColor || '#6366F1' }}
                  >
                    {t.author?.isSystem ? <Sparkles className="h-3 w-3" /> : (t.author?.displayName || '?')[0].toUpperCase()}
                  </span>
                  <span className="font-semibold text-white">{t.author?.displayName}</span>
                  {t.severity && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                        t.severity === 'HIGH'
                          ? 'bg-rose-500/25 text-rose-200'
                          : t.severity === 'MEDIUM'
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'bg-cyan-500/25 text-cyan-200'
                      }`}
                    >
                      {t.severity}
                    </span>
                  )}
                </div>
                {canComment && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void toggleResolve(t)}
                      className="rounded p-1 text-slate-400 hover:text-emerald-300"
                      title={t.resolved ? 'Reopen thread' : 'Resolve thread'}
                    >
                      <CheckCircle2 className={`h-3.5 w-3.5 ${t.resolved ? 'text-emerald-400' : ''}`} />
                    </button>
                    {(isOwner || t.author?.id === currentUserId) && (
                      <button
                        type="button"
                        onClick={() => void removeComment(t.id)}
                        className="rounded p-1 text-slate-400 hover:text-rose-300"
                        title="Delete comment"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-200">{t.body}</p>
              {t.anchorObjectId && (
                <button
                  type="button"
                  onClick={() => onFocusObject(t.anchorObjectId!)}
                  className="mt-1.5 inline-block text-[10px] font-medium text-indigo-300 hover:underline"
                >
                  Jump to pinned shape →
                </button>
              )}
              {t.aiEngine && <div className="mt-1 font-mono text-[10px] text-violet-300">AI · {t.aiEngine}</div>}

              {/* Replies */}
              {Array.isArray(t.replies) && t.replies.length > 0 && (
                <div className="mt-2 space-y-1.5 border-l-2 border-slate-700 pl-2.5">
                  {t.replies.map((r) => (
                    <div key={r.id} className="text-[11px]">
                      <span className="font-semibold text-slate-100">{r.author?.displayName}: </span>
                      <span className="text-slate-300">{r.body}</span>
                    </div>
                  ))}
                </div>
              )}

              {canComment && (
                replyTo === t.id ? (
                  <div className="mt-2 flex gap-1.5">
                    <input
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Reply…"
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void submitReply(t.id)}
                      className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Send
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setReplyTo(t.id); setReplyBody(''); }}
                    className="mt-2 flex items-center gap-1 text-[10px] font-medium text-slate-400 hover:text-indigo-300"
                  >
                    <CornerDownRight className="h-3 w-3" /> Reply
                  </button>
                )
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}

