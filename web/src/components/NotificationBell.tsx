import { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import { NotificationDto } from '@/types';

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [unread, setUnread] = useState(0);
  const navigate = useNavigate();

  const load = async () => {
    try {
      const res = await api.get('/notifications');
      setItems(res.data.notifications || []);
      setUnread(res.data.unreadCount || 0);
    } catch {
      // Ignore while offline
    }
  };

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 12_000);
    return () => clearInterval(id);
  }, []);

  const markAllRead = async () => {
    await api.post('/notifications/read-all');
    void load();
  };

  const openNotification = async (n: NotificationDto) => {
    if (!n.readAt) {
      await api.post(`/notifications/${n.id}/read`).catch(() => {});
    }
    setOpen(false);
    void load();
    navigate(`/boards/${n.boardId}`);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          void load();
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-900/90 text-slate-200 transition hover:border-indigo-400/60 hover:text-white"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="glass-panel absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-slate-700/60 px-4 py-3">
            <span className="font-display text-sm font-semibold text-white">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="flex items-center gap-1 text-xs font-medium text-indigo-300 hover:text-indigo-200"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400">
                No notifications yet. Mentions and AI reviews appear here.
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void openNotification(n)}
                  className={`block w-full border-b border-slate-800/70 px-4 py-3 text-left transition hover:bg-slate-800/60 ${
                    !n.readAt ? 'bg-indigo-500/10' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{n.title}</span>
                    {!n.readAt && <span className="h-2 w-2 rounded-full bg-indigo-400" />}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-300">{n.message}</p>
                  <span className="mt-1 block text-[10px] text-slate-400">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

