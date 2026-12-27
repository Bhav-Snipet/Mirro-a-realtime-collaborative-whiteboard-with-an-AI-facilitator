import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, LogOut, Users, Trash2, Sparkles, ArrowUpRight, FolderPlus, Activity, LayoutTemplate, Mic, Zap, Cpu } from 'lucide-react';
import toast from 'react-hot-toast';
import { AmbientSpotlight } from '@/components/AmbientSpotlight';
import { NotificationBell } from '@/components/NotificationBell';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { BoardDto, BoardRole, WorkspaceDto } from '@/types';
import { BOARD_TEMPLATES } from '@/board/templates';

export function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [selectedWs, setSelectedWs] = useState<string | null>(null);
  const [boards, setBoards] = useState<BoardDto[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [newWsName, setNewWsName] = useState('');
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<BoardRole>('EDITOR');

  const loadWorkspaces = async () => {
    const res = await api.get('/workspaces');
    const list = (res.data.workspaces || []) as WorkspaceDto[];
    setWorkspaces(list);
    if (list.length > 0 && !selectedWs) {
      setSelectedWs(list[0].id);
    }
  };

  const loadBoards = async () => {
    const res = await api.get('/boards');
    setBoards(res.data.boards || []);
  };

  const loadMembers = async (wsId: string) => {
    try {
      const res = await api.get(`/workspaces/${wsId}/members`);
      setMembers(res.data.members || []);
    } catch {
      setMembers([]);
    }
  };

  useEffect(() => {
    void loadWorkspaces();
    void loadBoards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedWs) void loadMembers(selectedWs);
  }, [selectedWs]);

  const createWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newWsName.trim();
    if (!name) {
      toast.error('Enter a workspace name first');
      return;
    }
    try {
      const res = await api.post('/workspaces', { name });
      setNewWsName('');
      await loadWorkspaces();
      setSelectedWs(res.data.id);
      toast.success(`Workspace "${name}" created`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not create workspace');
    }
  };

  const createBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    const wsId = selectedWs || workspaces[0]?.id;
    if (!wsId) {
      toast.error('Create a workspace first before adding a board');
      return;
    }
    const title = newBoardTitle.trim() || `Untitled Board ${boards.length + 1}`;
    try {
      const res = await api.post(`/workspaces/${wsId}/boards`, { title });
      setNewBoardTitle('');
      toast.success(`Created "${title}"`);
      navigate(`/boards/${res.data.id}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Editor or Owner role required');
    }
  };

  const inviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWs || !inviteEmail.trim()) return;
    try {
      await api.post(`/workspaces/${selectedWs}/members`, { email: inviteEmail.trim(), role: inviteRole });
      setInviteEmail('');
      void loadMembers(selectedWs);
      toast.success(`Invited as ${inviteRole}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Invite failed');
    }
  };

  const deleteBoard = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Delete this board permanently?')) return;
    try {
      await api.delete(`/boards/${id}`);
      void loadBoards();
      toast.success('Board deleted');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Owner role required');
    }
  };

  const createFromTemplate = async (templateId: string, title: string) => {
    const wsId = selectedWs || workspaces[0]?.id;
    if (!wsId) {
      toast.error('Create or select a workspace first');
      return;
    }
    try {
      const res = await api.post(`/workspaces/${wsId}/boards`, {
        title,
        description: `Started from ${title} template`,
      });
      toast.success(`Launching ${title} board`);
      navigate(`/boards/${res.data.id}?template=${templateId}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not create board from template');
    }
  };

  const activeWs = workspaces.find((w) => w.id === selectedWs);
  const visibleBoards = selectedWs ? boards.filter((b) => b.workspaceId === selectedWs || b.role !== 'OWNER') : boards;

  return (
    <AmbientSpotlight className="min-h-screen w-full">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B14]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 shadow-aurora">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div>
              <div className="font-display text-lg font-extrabold tracking-tight text-white">Mirro Studio</div>
              <div className="text-[10px] font-medium text-slate-400">Collaborative Spatial Canvas</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/dev')}
              className="hidden items-center gap-1.5 rounded-xl border border-indigo-400/35 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/20 sm:flex"
            >
              <Activity className="h-3.5 w-3.5" /> Dev Observatory
            </button>
            <NotificationBell />
            <div className="flex items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-900/90 px-3 py-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: user?.avatarColor || '#6366F1' }} />
              <span className="text-xs font-medium text-slate-100">{user?.displayName}</span>
            </div>
            <button
              type="button"
              onClick={() => { logout(); navigate('/login'); }}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-900/90 text-slate-300 transition hover:border-rose-400/50 hover:text-rose-200"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-8 lg:grid-cols-12">
        {/* Sidebar: Workspaces & Members */}
        <aside className="space-y-4 lg:col-span-4 xl:col-span-3">
          <div className="glass-panel rounded-2xl p-4">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-400">Workspaces</h2>
            <div className="mt-3 space-y-1.5">
              {workspaces.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedWs(w.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                    selectedWs === w.id
                      ? 'bg-indigo-600 text-white shadow-aurora'
                      : 'bg-slate-900/70 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{w.name}</span>
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-[9px] font-bold ${selectedWs === w.id ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'}`}>
                    {w.role}
                  </span>
                </button>
              ))}
            </div>
            <form onSubmit={createWorkspace} className="mt-3 flex gap-1.5">
              <input
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="New workspace…"
                className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-400 focus:outline-none"
              />
              <button type="submit" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-200 hover:bg-indigo-600 hover:text-white" title="Create workspace">
                <FolderPlus className="h-4 w-4" />
              </button>
            </form>
          </div>

          {activeWs && (
            <div className="glass-panel rounded-2xl p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Users className="h-3.5 w-3.5 text-cyan-300" /> Workspace Members
              </div>
              <div className="mt-2.5 space-y-1.5">
                {members.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between rounded-lg bg-slate-900/70 px-2.5 py-1.5 text-[11px]">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-100">{m.displayName}</div>
                      <div className="truncate text-[10px] text-slate-400">{m.email}</div>
                    </div>
                    <span className="ml-2 shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-indigo-300">{m.role}</span>
                  </div>
                ))}
              </div>
              {activeWs.role === 'OWNER' && (
                <form onSubmit={inviteMember} className="mt-3 space-y-1.5 border-t border-slate-800 pt-3">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="Invite registered email…"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-400 focus:outline-none"
                  />
                  <div className="flex gap-1.5">
                    <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as BoardRole)} className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white">
                      <option value="EDITOR">Editor</option>
                      <option value="COMMENTER">Commenter</option>
                      <option value="VIEWER">Viewer</option>
                    </select>
                    <button type="submit" className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">Invite</button>
                  </div>
                </form>
              )}
            </div>
          )}
        </aside>

        {/* Main: Boards Grid */}
        <section className="lg:col-span-8 xl:col-span-9">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="font-display text-2xl font-extrabold text-white">{activeWs?.name || 'All Boards'}</h1>
              <p className="text-xs text-slate-300">Open any board in two tabs to experience live CRDT sync and cursors.</p>
            </div>
            <form onSubmit={createBoard} className="flex gap-2">
              <input
                value={newBoardTitle}
                onChange={(e) => setNewBoardTitle(e.target.value)}
                placeholder="New board title…"
                className="w-48 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
              />
              <button type="submit" className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-aurora hover:from-indigo-500 hover:to-violet-500">
                <Plus className="h-4 w-4" /> New Board
              </button>
            </form>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleBoards.map((b, i) => (
              <motion.div
                key={b.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                onClick={() => navigate(`/boards/${b.id}`)}
                className="group glass-panel cursor-pointer overflow-hidden rounded-2xl transition hover:-translate-y-1 hover:border-indigo-400/60"
              >
                <div
                  className="relative flex h-28 items-end justify-between p-4"
                  style={{ background: `linear-gradient(135deg, ${b.thumbnailColor || '#312E81'}, #0B1120)` }}
                >
                  <div className="dot-grid-bg pointer-events-none absolute inset-0 opacity-60" />
                  <span className="relative rounded-full bg-black/45 px-2.5 py-0.5 text-[10px] font-bold text-slate-100 backdrop-blur">
                    {b.role}
                  </span>
                  <ArrowUpRight className="relative h-4 w-4 text-slate-200 opacity-0 transition group-hover:opacity-100" />
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-white group-hover:text-indigo-200">{b.title}</h3>
                    {b.role === 'OWNER' && (
                      <button
                        type="button"
                        onClick={(e) => void deleteBoard(b.id, e)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                        title="Delete board"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-300">{b.description || 'Collaborative CRDT whiteboard'}</p>
                  <div className="mt-3 text-[10px] font-medium text-slate-400">
                    Updated {new Date(b.updatedAt).toLocaleDateString()}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Interactive Template Gallery */}
          <div className="mt-10">
            <div className="flex items-center gap-2">
              <LayoutTemplate className="h-4 w-4 text-emerald-300" />
              <h2 className="font-display text-base font-bold text-white">Start from a Template</h2>
              <span className="text-xs text-slate-400">— launches pre-built editable CRDT canvas</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {BOARD_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void createFromTemplate(t.id, t.name)}
                  className="group glass-panel flex flex-col justify-between rounded-2xl p-3.5 text-left transition hover:-translate-y-0.5 hover:border-indigo-400/60"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-950" style={{ backgroundColor: t.accent }}>
                        {t.category}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">{t.items.length} items</span>
                    </div>
                    <div className="mt-2 font-display text-xs font-bold text-white group-hover:text-indigo-200">{t.name}</div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300">{t.description}</p>
                  </div>
                  <div className="mt-2.5 text-[10px] font-semibold text-indigo-300">Use template →</div>
                </button>
              ))}
            </div>
          </div>

          {/* Capability Highlights Strip */}
          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="glass-panel rounded-2xl p-4">
              <Cpu className="h-4 w-4 text-violet-300" />
              <div className="mt-2 font-display text-xs font-bold text-white">Async AI Facilitator</div>
              <p className="mt-1 text-[11px] text-slate-300">Cluster stickies, generate diagrams, summarize boards, and get AI system-design critique comments — undoable with Ctrl+Z.</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <Mic className="h-4 w-4 text-cyan-300" />
              <div className="mt-2 font-display text-xs font-bold text-white">Voice to Sticky Notes</div>
              <p className="mt-1 text-[11px] text-slate-300">Dictate brainstorm ideas live using your mic; sentences automatically split into color-coded sticky notes in one undoable batch.</p>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <Zap className="h-4 w-4 text-amber-300" />
              <div className="mt-2 font-display text-xs font-bold text-white">2,000-Object Spatial Engine</div>
              <p className="mt-1 text-[11px] text-slate-300">Dual-layer HTML5 Canvas with R-Tree culling, smart snap guides, minimap radar, and offline IndexedDB sync.</p>
            </div>
          </div>
        </section>
      </main>
    </AmbientSpotlight>
  );
}

