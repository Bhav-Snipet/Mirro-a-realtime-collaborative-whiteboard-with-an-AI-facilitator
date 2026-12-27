import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import RBush from 'rbush';
import toast from 'react-hot-toast';
import {
  MousePointer2, Hand, StickyNote, Square, Circle, Type, MoveRight, Frame, Pencil,
  Undo2, Redo2, Sparkles, MessageSquare, History, Download, LayoutTemplate, Share2,
  Mic, ArrowLeft, ZoomIn, ZoomOut, Maximize2, Trash2, Wifi, WifiOff, Palette, Zap,
  Keyboard, X, Activity, Plus,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BoardDto, BoardObject, CameraState, CanvasTheme, RemoteCursor, ToolType } from '@/types';
import { BoardCrdtClient, ConnectionStatus } from '@/board/crdtClient';
import { BOARD_TEMPLATES } from '@/board/templates';
import { drawObjectPrimitive, roundRect } from '@/board/export';
import { AiPanel } from '@/board/AiPanel';
import { CommentsPanel } from '@/board/CommentsPanel';
import { HistoryDialog } from '@/board/HistoryDialog';
import { ExportDialog, ShareDialog, TemplatesDialog } from '@/board/Dialogs';
import { VoiceStickyModal } from '@/board/VoiceStickyModal';
import { Minimap } from '@/board/Minimap';
import { STICKY_PALETTE, SHAPE_PALETTE, getReadableTextColor } from '@/lib/contrast';
import { NotificationBell } from '@/components/NotificationBell';

interface SpatialEntry {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  obj: BoardObject;
}

const TOOL_ITEMS: Array<{ id: ToolType; label: string; icon: any; shortcut: string }> = [
  { id: 'select', label: 'Select', icon: MousePointer2, shortcut: 'V' },
  { id: 'pan', label: 'Pan', icon: Hand, shortcut: 'H' },
  { id: 'sticky', label: 'Sticky Note', icon: StickyNote, shortcut: 'S' },
  { id: 'rect', label: 'Rectangle', icon: Square, shortcut: 'R' },
  { id: 'ellipse', label: 'Ellipse', icon: Circle, shortcut: 'O' },
  { id: 'text', label: 'Text', icon: Type, shortcut: 'T' },
  { id: 'connector', label: 'Connector', icon: MoveRight, shortcut: 'C' },
  { id: 'frame', label: 'Frame', icon: Frame, shortcut: 'F' },
  { id: 'pen', label: 'Pen', icon: Pencil, shortcut: 'P' },
];

export function BoardPage() {
  const { boardId } = useParams<{ boardId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [board, setBoard] = useState<BoardDto | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [objects, setObjects] = useState<BoardObject[]>([]);
  const [cursors, setCursors] = useState<RemoteCursor[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tool, setTool] = useState<ToolType>('select');
  const [theme, setTheme] = useState<CanvasTheme>('blueprint');
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [commentsRev, setCommentsRev] = useState(0);
  const [rightPanel, setRightPanel] = useState<'none' | 'ai' | 'comments'>('none');
  const [modal, setModal] = useState<'none' | 'history' | 'export' | 'templates' | 'share' | 'voice' | 'shortcuts'>('none');
  const [aiRunning, setAiRunning] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [participants, setParticipants] = useState<Array<{ id: string; displayName: string; email: string; avatarColor: string; role: string }>>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; objId: string } | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [connectorSourceId, setConnectorSourceId] = useState<string | null>(null);
  const [stats, setStats] = useState({ fps: 60, visible: 0, total: 0 });
  const [camera, setCamera] = useState<CameraState>({ x: 80, y: 80, zoom: 1 });

  const containerRef = useRef<HTMLDivElement>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const crdtRef = useRef<BoardCrdtClient | null>(null);
  const objectsRef = useRef<BoardObject[]>([]);
  const allMapRef = useRef<Map<string, BoardObject>>(new Map());
  const connectorCacheRef = useRef<BoardObject[]>([]);
  const templateAppliedRef = useRef(false);
  const cameraRef = useRef<CameraState>(camera);
  const selectedRef = useRef<string[]>(selectedIds);
  const cursorsRef = useRef<RemoteCursor[]>(cursors);
  const themeRef = useRef<CanvasTheme>(theme);
  const dragRef = useRef<any>(null);
  const marqueeRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const snapGuidesRef = useRef<{ x: number | null; y: number | null }>({ x: null, y: null });
  const connectorFromRef = useRef<string | null>(null);
  const penPointsRef = useRef<number[][]>([]);
  const spaceDownRef = useRef(false);
  const rtreeRef = useRef<RBush<SpatialEntry>>(new RBush<SpatialEntry>());
  const frameCountRef = useRef({ frames: 0, lastTs: performance.now() });

  cameraRef.current = camera;
  selectedRef.current = selectedIds;
  cursorsRef.current = cursors;
  themeRef.current = theme;

  const canEdit = board?.role === 'OWNER' || board?.role === 'EDITOR';
  const canComment = canEdit || board?.role === 'COMMENTER';
  const isOwner = board?.role === 'OWNER';

  // Fetch board metadata & role + participants for canvas @mentions
  useEffect(() => {
    if (!boardId) return;
    api.get(`/boards/${boardId}`)
      .then((res) => {
        setBoard(res.data);
        if (res.data.canvasTheme) setTheme(res.data.canvasTheme);
      })
      .catch(() => {
        toast.error('Board not found or access denied');
        navigate('/dashboard');
      });
    api.get(`/boards/${boardId}/participants`)
      .then((res) => setParticipants(res.data.participants || []))
      .catch(() => {});
  }, [boardId, navigate]);

  // Connect Yjs CRDT + IndexedDB + WebSocket
  useEffect(() => {
    if (!boardId || !user || !board) return;
    const client = new BoardCrdtClient(boardId, user, board.role, {
      onObjectsChange: (list) => {
        objectsRef.current = list;
        allMapRef.current = new Map(list.map((o) => [o.id, o]));
        connectorCacheRef.current = list.filter((o) => o.type === 'connector' && (o.fromId || o.toId));
        // Rebuild R-Tree spatial index in O(n log n) only when doc mutates
        const tree = new RBush<SpatialEntry>();
        const entries: SpatialEntry[] = list.map((o) => ({
          minX: Math.min(o.x, o.x + (o.w || 40)),
          minY: Math.min(o.y, o.y + (o.h || 40)),
          maxX: Math.max(o.x, o.x + (o.w || 40)) + 20,
          maxY: Math.max(o.y, o.y + (o.h || 40)) + 20,
          obj: o,
        }));
        tree.load(entries);
        rtreeRef.current = tree;
        setObjects(list);
      },
      onStatusChange: setStatus,
      onCursorsChange: setCursors,
      onCommentsRevChange: setCommentsRev,
      onUndoStateChange: (u, r) => { setCanUndo(u); setCanRedo(r); },
      onAiUndoCapture: (info) => toast.success(`AI ${info.kind.toLowerCase()} landed (${info.engine}) — synced live!`),
    });
    crdtRef.current = client;
    // Auto-apply ?template=<id> cleanly once when jumping from Dashboard Template Gallery or Live Demo
    const params = new URLSearchParams(window.location.search);
    const tplId = params.get('template');
    if (tplId && !templateAppliedRef.current) {
      const tpl = BOARD_TEMPLATES.find((t) => t.id === tplId);
      if (tpl) {
        templateAppliedRef.current = true;
        window.history.replaceState({}, '', window.location.pathname);
        window.setTimeout(() => {
          if (objectsRef.current.length === 0 && crdtRef.current) {
            const keyToId = new Map<string, string>();
            const batch = tpl.items.map((it) => {
              const id = `tpl_${crypto.randomUUID().slice(0, 8)}`;
              keyToId.set(it.key, id);
              return {
                id, type: it.type, x: 80 + it.x, y: 110 + it.y, w: it.w, h: it.h,
                text: it.text, color: it.color, strokeColor: it.strokeColor,
                fontSize: it.fontSize,
                zIndex: it.zIndex ?? 1,
                fromId: it.fromKey ? keyToId.get(it.fromKey) : undefined,
                toId: it.toKey ? keyToId.get(it.toKey) : undefined,
              };
            });
            crdtRef.current.batchCreate(batch);
            const cw = containerRef.current?.clientWidth || 1200;
            const ch = containerRef.current?.clientHeight || 720;
            const zoom = Math.min(0.95, Math.max(0.55, Math.min(cw / 1280, ch / 700)));
            setCamera({ x: 80, y: 80, zoom });
          }
        }, 420);
      }
    }
    return () => {
      client.destroy();
      crdtRef.current = null;
    };
  }, [boardId, user, board?.id, board?.role]);

  // Dual-layer Canvas Render Loop (static cached objects + dynamic interactive overlay)
  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      const container = containerRef.current;
      const sCanvas = staticCanvasRef.current;
      const oCanvas = overlayCanvasRef.current;
      if (container && sCanvas && oCanvas) {
        const dpr = window.devicePixelRatio || 1;
        const cw = container.clientWidth;
        const ch = container.clientHeight;
        if (sCanvas.width !== cw * dpr || sCanvas.height !== ch * dpr) {
          sCanvas.width = cw * dpr;
          sCanvas.height = ch * dpr;
          oCanvas.width = cw * dpr;
          oCanvas.height = ch * dpr;
        }

        const cam = cameraRef.current;
        const th = themeRef.current;
        const sCtx = sCanvas.getContext('2d')!;
        sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Background fill + infinite dot grid
        sCtx.fillStyle = th === 'paper' ? '#FAF8F5' : th === 'slate' ? '#1E293B' : '#0B1120';
        sCtx.fillRect(0, 0, cw, ch);

        const gridStep = Math.max(16, 28 * cam.zoom);
        const offsetX = ((cam.x % gridStep) + gridStep) % gridStep;
        const offsetY = ((cam.y % gridStep) + gridStep) % gridStep;
        const dotColor = th === 'paper' ? 'rgba(100,116,139,0.28)' : 'rgba(148,163,184,0.20)';
        if (gridStep >= 20) {
          sCtx.fillStyle = dotColor;
          sCtx.beginPath();
          for (let gx = offsetX; gx < cw; gx += gridStep) {
            for (let gy = offsetY; gy < ch; gy += gridStep) {
              sCtx.rect(gx, gy, 1.5, 1.5);
            }
          }
          sCtx.fill();
        }

        // Spatial R-Tree Viewport Culling!
        const minWX = -cam.x / cam.zoom - 120;
        const minWY = -cam.y / cam.zoom - 120;
        const maxWX = (cw - cam.x) / cam.zoom + 120;
        const maxWY = (ch - cam.y) / cam.zoom + 120;
        const hits = rtreeRef.current.search({ minX: minWX, minY: minWY, maxX: maxWX, maxY: maxWY });
        const allMap = allMapRef.current;

        // Include connectors attached to visible shapes (cached list, zero O(n) scan overhead)
        const visibleSet = new Set(hits.map((h) => h.obj));
        for (const conn of connectorCacheRef.current) {
          visibleSet.add(conn);
        }
        const visible = Array.from(visibleSet).sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
        const disableShadows = visible.length > 40;

        sCtx.save();
        sCtx.translate(cam.x, cam.y);
        sCtx.scale(cam.zoom, cam.zoom);
        for (const obj of visible) {
          drawObjectPrimitive(sCtx, obj, allMap, th, cam.zoom, disableShadows);
        }
        sCtx.restore();

        // Foreground Interactive Overlay Canvas (selections, resize handles, marquee, live pen, remote cursors)
        const oCtx = oCanvas.getContext('2d')!;
        oCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        oCtx.clearRect(0, 0, cw, ch);
        oCtx.save();
        oCtx.translate(cam.x, cam.y);
        oCtx.scale(cam.zoom, cam.zoom);

        const selSet = new Set(selectedRef.current);
        for (const obj of visible) {
          if (connectorFromRef.current === obj.id) {
            oCtx.save();
            oCtx.strokeStyle = '#22D3EE';
            oCtx.lineWidth = 2.5 / cam.zoom;
            oCtx.setLineDash([6 / cam.zoom, 4 / cam.zoom]);
            oCtx.strokeRect(obj.x - 5, obj.y - 5, (obj.w || 40) + 10, (obj.h || 40) + 10);
            oCtx.restore();
          }
          if (selSet.has(obj.id)) {
            oCtx.strokeStyle = '#6366F1';
            oCtx.lineWidth = 2 / cam.zoom;
            oCtx.strokeRect(obj.x - 3, obj.y - 3, (obj.w || 40) + 6, (obj.h || 40) + 6);
            // Resize handle
            const hs = 9 / cam.zoom;
            oCtx.fillStyle = '#FFFFFF';
            oCtx.fillRect(obj.x + obj.w - hs / 2, obj.y + obj.h - hs / 2, hs, hs);
            oCtx.strokeRect(obj.x + obj.w - hs / 2, obj.y + obj.h - hs / 2, hs, hs);
          }
        }

        // In-progress freehand stroke
        if (penPointsRef.current.length > 1) {
          oCtx.strokeStyle = '#818CF8';
          oCtx.lineWidth = 3;
          oCtx.lineCap = 'round';
          oCtx.beginPath();
          penPointsRef.current.forEach((pt, idx) => (idx === 0 ? oCtx.moveTo(pt[0], pt[1]) : oCtx.lineTo(pt[0], pt[1])));
          oCtx.stroke();
        }

        // Drag marquee box
        if (marqueeRef.current) {
          const m = marqueeRef.current;
          oCtx.fillStyle = 'rgba(99, 102, 241, 0.14)';
          oCtx.strokeStyle = '#818CF8';
          oCtx.lineWidth = 1.5 / cam.zoom;
          oCtx.fillRect(Math.min(m.x1, m.x2), Math.min(m.y1, m.y2), Math.abs(m.x2 - m.x1), Math.abs(m.y2 - m.y1));
          oCtx.strokeRect(Math.min(m.x1, m.x2), Math.min(m.y1, m.y2), Math.abs(m.x2 - m.x1), Math.abs(m.y2 - m.y1));
        }

        // Smart alignment snap guides (architect drafting feel)
        if (snapGuidesRef.current.x !== null || snapGuidesRef.current.y !== null) {
          oCtx.save();
          oCtx.strokeStyle = '#22D3EE';
          oCtx.lineWidth = 1.25 / cam.zoom;
          oCtx.setLineDash([5 / cam.zoom, 4 / cam.zoom]);
          if (snapGuidesRef.current.x !== null) {
            oCtx.beginPath();
            oCtx.moveTo(snapGuidesRef.current.x, minWY - 100);
            oCtx.lineTo(snapGuidesRef.current.x, maxWY + 100);
            oCtx.stroke();
          }
          if (snapGuidesRef.current.y !== null) {
            oCtx.beginPath();
            oCtx.moveTo(minWX - 100, snapGuidesRef.current.y);
            oCtx.lineTo(maxWX + 100, snapGuidesRef.current.y);
            oCtx.stroke();
          }
          oCtx.restore();
        }

        oCtx.restore();

        // Remote collaborator cursors (screen-space pills so they stay razor sharp at any zoom!)
        for (const c of cursorsRef.current) {
          const sx = c.x * cam.zoom + cam.x;
          const sy = c.y * cam.zoom + cam.y;
          oCtx.save();
          oCtx.translate(sx, sy);
          oCtx.fillStyle = c.color;
          oCtx.beginPath();
          oCtx.moveTo(0, 0);
          oCtx.lineTo(0, 15);
          oCtx.lineTo(5, 11);
          oCtx.lineTo(11, 12);
          oCtx.closePath();
          oCtx.fill();
          oCtx.font = '600 11px Inter, sans-serif';
          const tw = oCtx.measureText(c.name).width + 12;
          roundRect(oCtx, 8, 12, tw, 20, 6);
          oCtx.fill();
          oCtx.fillStyle = '#FFFFFF';
          oCtx.textBaseline = 'middle';
          oCtx.fillText(c.name, 14, 22);
          oCtx.restore();
        }

        // FPS & culled object counter (sampled ~2x/sec)
        frameCountRef.current.frames++;
        const now = performance.now();
        if (now - frameCountRef.current.lastTs >= 500) {
          const fps = Math.round((frameCountRef.current.frames * 1000) / (now - frameCountRef.current.lastTs));
          setStats({ fps, visible: hits.length, total: objectsRef.current.length });
          frameCountRef.current.frames = 0;
          frameCountRef.current.lastTs = now;
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingId || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') { spaceDownRef.current = true; return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) crdtRef.current?.redo();
        else crdtRef.current?.undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && canEdit && selectedRef.current.length > 0) {
        e.preventDefault();
        const dup = crdtRef.current?.duplicateObjects(selectedRef.current) || [];
        if (dup.length > 0) setSelectedIds(dup);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && canEdit && selectedRef.current.length > 0) {
        crdtRef.current?.deleteObjects(selectedRef.current);
        setSelectedIds([]);
        return;
      }
      if (e.key === 'Escape') {
        setTool('select');
        setAddMenuOpen(false);
        setContextMenu(null);
        connectorFromRef.current = null;
        setConnectorSourceId(null);
        return;
      }
      if (e.key === '?') { setModal((m) => (m === 'shortcuts' ? 'none' : 'shortcuts')); return; }
      const map: Record<string, ToolType> = { v: 'select', h: 'pan', s: 'sticky', r: 'rect', o: 'ellipse', t: 'text', c: 'connector', f: 'frame', p: 'pen' };
      const mapped = map[e.key.toLowerCase()];
      if (mapped) setTool(mapped);
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'Space') spaceDownRef.current = false; };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [canEdit, editingId]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = overlayCanvasRef.current!.getBoundingClientRect();
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - cam.x) / cam.zoom,
      y: (clientY - rect.top - cam.y) / cam.zoom,
    };
  };

  const hitTest = (wx: number, wy: number): BoardObject | null => {
    const hits = rtreeRef.current.search({ minX: wx - 2, minY: wy - 2, maxX: wx + 2, maxY: wy + 2 });
    const sorted = hits.map((h) => h.obj).sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0));
    for (const o of sorted) {
      if (wx >= o.x && wx <= o.x + (o.w || 40) && wy >= o.y && wy <= o.y + (o.h || 40)) {
        return o;
      }
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editingId) return;
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);

    // Panning via Pan tool, middle mouse, or Space+drag
    if (tool === 'pan' || e.button === 1 || spaceDownRef.current) {
      dragRef.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, cx: camera.x, cy: camera.y };
      return;
    }

    if (!canEdit) {
      dragRef.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, cx: camera.x, cy: camera.y };
      return;
    }

    if (tool === 'pen') {
      penPointsRef.current = [[wx, wy]];
      dragRef.current = { kind: 'pen' };
      return;
    }

    if (tool === 'connector') {
      const hit = hitTest(wx, wy);
      if (hit) {
        if (!connectorFromRef.current) {
          connectorFromRef.current = hit.id;
          setConnectorSourceId(hit.id);
          toast('Now click the target shape to connect', { id: 'conn-hint' });
        } else if (connectorFromRef.current !== hit.id) {
          crdtRef.current?.createObject({
            type: 'connector',
            x: wx,
            y: wy,
            w: 60,
            h: 20,
            text: '',
            color: '#818CF8',
            fromId: connectorFromRef.current,
            toId: hit.id,
            zIndex: 1,
          });
          connectorFromRef.current = null;
          setConnectorSourceId(null);
          setTool('select');
          toast.success('Connector added', { id: 'conn-hint' });
        }
      }
      return;
    }

    // Creation tools
    if (tool !== 'select') {
      const defaults: Record<string, Partial<BoardObject>> = {
        sticky: { w: 200, h: 150, text: 'New idea…', color: STICKY_PALETTE[Math.floor(Math.random() * STICKY_PALETTE.length)].hex },
        rect: { w: 180, h: 90, text: 'Component', color: '#4F46E5', strokeColor: '#A5B4FC' },
        ellipse: { w: 150, h: 80, text: 'Client', color: '#0E7490', strokeColor: '#67E8F9' },
        text: { w: 220, h: 40, text: 'Double-click to edit', color: 'transparent', fontSize: 18 },
        frame: { w: 420, h: 280, text: 'Frame Section', color: 'rgba(99,102,241,0.10)', zIndex: 0 },
      };
      const d = defaults[tool] || { w: 160, h: 90, text: '' };
      const id = crdtRef.current?.createObject({
        type: tool as any,
        x: Math.round(wx - (d.w || 160) / 2),
        y: Math.round(wy - (d.h || 90) / 2),
        w: d.w || 160,
        h: d.h || 90,
        text: d.text,
        color: d.color,
        strokeColor: d.strokeColor,
        fontSize: d.fontSize,
        zIndex: d.zIndex,
      });
      if (id) setSelectedIds([id]);
      setTool('select');
      return;
    }

    // Check resize handle on selected object first
    if (selectedIds.length === 1) {
      const selObj = objects.find((o) => o.id === selectedIds[0]);
      if (selObj) {
        const hx = selObj.x + selObj.w;
        const hy = selObj.y + selObj.h;
        if (Math.hypot(wx - hx, wy - hy) < 14 / camera.zoom) {
          dragRef.current = { kind: 'resize', obj: selObj, startW: selObj.w, startH: selObj.h, sx: wx, sy: wy };
          return;
        }
      }
    }

    const hit = hitTest(wx, wy);
    if (hit) {
      const nextSel = e.shiftKey
        ? (selectedIds.includes(hit.id) ? selectedIds.filter((i) => i !== hit.id) : [...selectedIds, hit.id])
        : (selectedIds.includes(hit.id) ? selectedIds : [hit.id]);
      setSelectedIds(nextSel);
      const initials = nextSel
        .map((id) => objects.find((o) => o.id === id))
        .filter((o): o is BoardObject => Boolean(o))
        .map((o) => ({ id: o.id, x: o.x, y: o.y }));
      dragRef.current = { kind: 'move', sx: wx, sy: wy, initials };
    } else {
      if (!e.shiftKey) setSelectedIds([]);
      marqueeRef.current = { x1: wx, y1: wy, x2: wx, y2: wy };
      dragRef.current = { kind: 'marquee' };
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);
    crdtRef.current?.setCursor(wx, wy);

    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === 'pan') {
      setCamera((c) => ({ ...c, x: drag.cx + (e.clientX - drag.sx), y: drag.cy + (e.clientY - drag.sy) }));
    } else if (drag.kind === 'move') {
      let dx = wx - drag.sx;
      let dy = wy - drag.sy;
      let guideX: number | null = null;
      let guideY: number | null = null;
      // Snap single dragged item to peer object edges/centers within 6px
      if (drag.initials.length === 1) {
        const init = drag.initials[0];
        const rawX = init.x + dx;
        const rawY = init.y + dy;
        const movingSet = new Set([init.id]);
        for (const peer of objectsRef.current) {
          if (movingSet.has(peer.id) || peer.type === 'connector') continue;
          if (guideX === null && Math.abs(rawX - peer.x) < 6) { dx = peer.x - init.x; guideX = peer.x; }
          if (guideY === null && Math.abs(rawY - peer.y) < 6) { dy = peer.y - init.y; guideY = peer.y; }
          if (guideX !== null && guideY !== null) break;
        }
      }
      snapGuidesRef.current = { x: guideX, y: guideY };
      crdtRef.current?.batchMove(drag.initials.map((it: any) => ({ id: it.id, x: Math.round(it.x + dx), y: Math.round(it.y + dy) })));
    } else if (drag.kind === 'resize') {
      crdtRef.current?.updateObject(drag.obj.id, {
        w: Math.max(40, Math.round(drag.startW + (wx - drag.sx))),
        h: Math.max(30, Math.round(drag.startH + (wy - drag.sy))),
      });
    } else if (drag.kind === 'marquee' && marqueeRef.current) {
      marqueeRef.current.x2 = wx;
      marqueeRef.current.y2 = wy;
    } else if (drag.kind === 'pen') {
      penPointsRef.current.push([wx, wy]);
    }
  };

  const onPointerUp = () => {
    const drag = dragRef.current;
    if (drag?.kind === 'marquee' && marqueeRef.current) {
      const m = marqueeRef.current;
      const minX = Math.min(m.x1, m.x2), maxX = Math.max(m.x1, m.x2);
      const minY = Math.min(m.y1, m.y2), maxY = Math.max(m.y1, m.y2);
      const hits = rtreeRef.current.search({ minX, minY, maxX, maxY });
      setSelectedIds(hits.map((h) => h.obj.id));
      marqueeRef.current = null;
    } else if (drag?.kind === 'pen' && penPointsRef.current.length > 2) {
      const pts = penPointsRef.current;
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      crdtRef.current?.createObject({
        type: 'pen',
        x: Math.min(...xs),
        y: Math.min(...ys),
        w: Math.max(10, Math.max(...xs) - Math.min(...xs)),
        h: Math.max(10, Math.max(...ys) - Math.min(...ys)),
        color: '#818CF8',
        strokeWidth: 3,
        points: pts,
      });
      penPointsRef.current = [];
      setTool('select');
    }
    dragRef.current = null;
    snapGuidesRef.current = { x: null, y: null };
  };

  const onContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);
    const hit = hitTest(wx, wy);
    if (hit) {
      setSelectedIds([hit.id]);
      setContextMenu({ x: e.clientX, y: e.clientY, objId: hit.id });
    } else {
      setContextMenu(null);
    }
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canEdit) return;
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);
    const hit = hitTest(wx, wy);
    if (hit && hit.type !== 'pen') {
      setEditingId(hit.id);
      setEditingText(hit.text || '');
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const rect = overlayCanvasRef.current!.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      setCamera((cam) => {
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const nextZoom = Math.min(4, Math.max(0.1, cam.zoom * factor));
        return {
          zoom: nextZoom,
          x: px - ((px - cam.x) / cam.zoom) * nextZoom,
          y: py - ((py - cam.y) / cam.zoom) * nextZoom,
        };
      });
    } else {
      setCamera((cam) => ({ ...cam, x: cam.x - e.deltaX, y: cam.y - e.deltaY }));
    }
  };

  const commitTextEdit = () => {
    if (editingId) {
      const textToSave = editingText;
      const objId = editingId;
      crdtRef.current?.updateObject(objId, { text: textToSave });
      setEditingId(null);
      setMentionQuery(null);
      if (boardId && textToSave.includes('@')) {
        api.post(`/boards/${boardId}/mentions`, { objectId: objId, text: textToSave })
          .then((res) => {
            const count = Number(res.data?.notifiedCount || 0);
            if (count > 0) {
              toast.success(`Notified ${count} mentioned teammate${count === 1 ? '' : 's'}`);
            }
          })
          .catch(() => {});
      }
    }
  };

  const insertCanvasMention = (displayName: string) => {
    const clean = displayName.replace(/\s+/g, '');
    setEditingText((prev) => `${prev.replace(/@[\w.+\-]*$/, '')}@${clean} `);
    setMentionQuery(null);
  };

  const matchingMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return participants.filter((p) =>
      p.displayName.toLowerCase().replace(/\s+/g, '').includes(q)
      || p.email.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [mentionQuery, participants]);

  const focusObject = useCallback((objectId: string) => {
    const target = objectsRef.current.find((o) => o.id === objectId);
    const container = containerRef.current;
    if (!target || !container) return;
    setSelectedIds([target.id]);
    setCamera({
      zoom: 1,
      x: container.clientWidth / 2 - (target.x + target.w / 2),
      y: container.clientHeight / 2 - (target.y + target.h / 2),
    });
  }, []);

  const spawn2000StressTest = () => {
    if (!canEdit || !crdtRef.current) return;
    const t0 = performance.now();
    const items: Array<Omit<BoardObject, 'id'>> = [];
    const cols = 50;
    for (let i = 0; i < 2000; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const isSticky = i % 3 !== 0;
      items.push({
        type: isSticky ? 'sticky' : 'rect',
        x: c * 220,
        y: r * 180,
        w: isSticky ? 180 : 170,
        h: isSticky ? 130 : 90,
        text: isSticky ? `Note #${i + 1}` : `Node ${i + 1}`,
        color: isSticky
          ? STICKY_PALETTE[i % STICKY_PALETTE.length].hex
          : SHAPE_PALETTE[i % SHAPE_PALETTE.length].hex,
        zIndex: i + 1,
      });
    }
    crdtRef.current.batchCreate(items);
    const dt = Math.round(performance.now() - t0);
    setCamera({ x: 40, y: 40, zoom: 0.35 });
    toast.success(`Spawned 2,000 objects in ${dt}ms! Try panning — R-Tree culled.`);
  };

  const quickAddObject = (type: 'sticky' | 'rect' | 'ellipse' | 'text' | 'frame') => {
    setAddMenuOpen(false);
    if (!canEdit || !crdtRef.current) {
      toast.error('Editor or Owner role required to add objects');
      return;
    }
    const cw = containerRef.current?.clientWidth || 1000;
    const ch = containerRef.current?.clientHeight || 640;
    const jitter = ((objectsRef.current.length % 5) - 2) * 22;
    const cx = Math.round((cw / 2 - camera.x) / camera.zoom + jitter);
    const cy = Math.round((ch / 2 - camera.y) / camera.zoom + jitter);
    const defaults: Record<string, Partial<BoardObject>> = {
      sticky: { w: 200, h: 150, text: 'Double-click to edit', color: STICKY_PALETTE[objectsRef.current.length % STICKY_PALETTE.length].hex },
      rect: { w: 180, h: 90, text: 'Component', color: '#4F46E5', strokeColor: '#A5B4FC' },
      ellipse: { w: 156, h: 82, text: 'Client', color: '#0E7490', strokeColor: '#67E8F9' },
      text: { w: 240, h: 38, text: 'Section Heading', color: 'transparent', fontSize: 20 },
      frame: { w: 460, h: 300, text: 'Frame Section', color: 'rgba(99,102,241,0.10)', zIndex: 0 },
    };
    const d = defaults[type];
    const id = crdtRef.current.createObject({
      type,
      x: Math.round(cx - (d.w || 180) / 2),
      y: Math.round(cy - (d.h || 100) / 2),
      w: d.w || 180,
      h: d.h || 100,
      text: d.text,
      color: d.color,
      strokeColor: d.strokeColor,
      fontSize: d.fontSize,
      zIndex: d.zIndex,
    });
    setSelectedIds([id]);
    setTool('select');
    toast.success(`Added ${type}`);
  };

  const applyTemplate = (template: any) => {
    if (!crdtRef.current) return;
    const keyToId = new Map<string, string>();
    const cw = containerRef.current?.clientWidth || 1200;
    const ch = containerRef.current?.clientHeight || 720;
    const offsetX = Math.round(-camera.x / camera.zoom + 110);
    const offsetY = Math.round(-camera.y / camera.zoom + 110);
    const batch = template.items.map((it: any) => {
      const id = `tpl_${crypto.randomUUID().slice(0, 8)}`;
      keyToId.set(it.key, id);
      return {
        id,
        type: it.type,
        x: offsetX + it.x,
        y: offsetY + it.y,
        w: it.w,
        h: it.h,
        text: it.text,
        color: it.color,
        strokeColor: it.strokeColor,
        fontSize: it.fontSize,
        zIndex: it.zIndex ?? 1,
        fromId: it.fromKey ? keyToId.get(it.fromKey) : undefined,
        toId: it.toKey ? keyToId.get(it.toKey) : undefined,
      };
    });
    crdtRef.current.batchCreate(batch);
    const xs = batch.map((b: any) => b.x);
    const ys = batch.map((b: any) => b.y);
    const maxX = Math.max(...batch.map((b: any) => b.x + (b.w || 120)));
    const maxY = Math.max(...batch.map((b: any) => b.y + (b.h || 80)));
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const fitZoom = Math.min(1, Math.max(0.45, Math.min((cw - 140) / Math.max(200, maxX - minX), (ch - 140) / Math.max(200, maxY - minY))));
    setCamera({ zoom: fitZoom, x: Math.round(cw / 2 - ((minX + maxX) / 2) * fitZoom), y: Math.round(ch / 2 - ((minY + maxY) / 2) * fitZoom) });
    toast.success(`Added "${template.name}" template (1 undo step)`);
  };

  const selectedObj = useMemo(() => (selectedIds.length === 1 ? objects.find((o) => o.id === selectedIds[0]) : null), [selectedIds, objects]);
  const editingObj = useMemo(() => (editingId ? objects.find((o) => o.id === editingId) : null), [editingId, objects]);

  const cycleTheme = () => {
    const order: CanvasTheme[] = ['blueprint', 'paper', 'slate'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    if (canEdit && boardId) api.patch(`/boards/${boardId}`, { canvasTheme: next }).catch(() => {});
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#070B14] text-slate-100">
      {/* Top Studio Bar */}
      <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-[#070B14]/95 px-3 backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900 text-slate-200 hover:border-indigo-400"
            title="Back to Dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-white">{board?.title || 'Loading…'}</span>
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[9px] font-bold text-indigo-300">{board?.role}</span>
            </div>
            <div className="flex items-center gap-2 text-[10px]">
              <span className={`flex items-center gap-1 font-medium ${status === 'connected' ? 'text-emerald-400' : status === 'offline' ? 'text-amber-400' : 'text-slate-400'}`}>
                {status === 'connected' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {status === 'connected' ? 'Live CRDT' : status === 'offline' ? 'Offline (merging on reconnect)' : 'Syncing…'}
              </span>
              <span className="font-mono text-slate-400">· {stats.fps} fps · {stats.visible}/{stats.total} culled</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={cycleTheme} className="hidden items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-400 sm:flex" title="Switch canvas theme">
            <Palette className="h-3.5 w-3.5 text-cyan-300" /> {theme}
          </button>
          {canEdit && (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAddMenuOpen((v) => !v)}
                  className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-aurora transition hover:bg-indigo-500"
                  title="Add object directly to canvas center"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
                {addMenuOpen && (
                  <div className="glass-panel absolute right-0 top-10 z-50 w-48 overflow-hidden rounded-xl py-1.5 text-xs shadow-2xl">
                    <button type="button" onClick={() => quickAddObject('sticky')} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-slate-100 hover:bg-indigo-500/20">
                      <StickyNote className="h-3.5 w-3.5 text-amber-300" /> Sticky Note
                    </button>
                    <button type="button" onClick={() => quickAddObject('rect')} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-slate-100 hover:bg-indigo-500/20">
                      <Square className="h-3.5 w-3.5 text-indigo-300" /> Rectangle
                    </button>
                    <button type="button" onClick={() => quickAddObject('ellipse')} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-slate-100 hover:bg-indigo-500/20">
                      <Circle className="h-3.5 w-3.5 text-cyan-300" /> Ellipse
                    </button>
                    <button type="button" onClick={() => quickAddObject('text')} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-slate-100 hover:bg-indigo-500/20">
                      <Type className="h-3.5 w-3.5 text-slate-200" /> Text Heading
                    </button>
                    <button type="button" onClick={() => quickAddObject('frame')} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-slate-100 hover:bg-indigo-500/20">
                      <Frame className="h-3.5 w-3.5 text-violet-300" /> Frame Section
                    </button>
                    <button type="button" onClick={() => { setAddMenuOpen(false); setTool('connector'); toast('Click source shape, then target shape'); }} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-slate-100 hover:bg-indigo-500/20">
                      <MoveRight className="h-3.5 w-3.5 text-emerald-300" /> Connector Arrow
                    </button>
                    <div className="my-1 border-t border-slate-700/60" />
                    <button type="button" onClick={() => { setAddMenuOpen(false); setModal('voice'); }} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-cyan-200 hover:bg-indigo-500/20">
                      <Mic className="h-3.5 w-3.5" /> Voice to Sticky
                    </button>
                    <button type="button" onClick={() => { setAddMenuOpen(false); setModal('templates'); }} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-emerald-200 hover:bg-indigo-500/20">
                      <LayoutTemplate className="h-3.5 w-3.5" /> From Template…
                    </button>
                  </div>
                )}
              </div>
              <button type="button" onClick={() => setModal('voice')} className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20">
                <Mic className="h-3.5 w-3.5" /> Voice
              </button>
              <button type="button" onClick={() => setModal('templates')} className="hidden items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-400 md:flex">
                <LayoutTemplate className="h-3.5 w-3.5" /> Templates
              </button>
              <button type="button" onClick={spawn2000StressTest} className="hidden items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20 lg:flex" title="Benchmark 2,000 objects">
                <Zap className="h-3.5 w-3.5" /> 2k Test
              </button>
            </>
          )}
          <button type="button" onClick={() => setModal('history')} className="flex items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-400">
            <History className="h-3.5 w-3.5" /> <span className="hidden sm:inline">History</span>
          </button>
          <button type="button" onClick={() => setModal('export')} className="flex items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-400">
            <Download className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Export</span>
          </button>
          {isOwner && (
            <button type="button" onClick={() => setModal('share')} className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500">
              <Share2 className="h-3.5 w-3.5" /> Share
            </button>
          )}
          <button
            type="button"
            onClick={() => setRightPanel((p) => (p === 'comments' ? 'none' : 'comments'))}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${rightPanel === 'comments' ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200' : 'border-slate-700/70 bg-slate-900 text-slate-200'}`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setRightPanel((p) => (p === 'ai' ? 'none' : 'ai'))}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-white shadow-ai-glow transition ${rightPanel === 'ai' ? 'bg-gradient-to-r from-violet-500 to-cyan-500' : 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500'}`}
          >
            <Sparkles className="h-3.5 w-3.5" /> AI
          </button>
          <button
            type="button"
            onClick={() => navigate('/dev')}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900 text-emerald-300 hover:border-emerald-400 md:flex"
            title="Dev Observatory"
          >
            <Activity className="h-3.5 w-3.5" />
          </button>
          <NotificationBell />
        </div>
      </header>

      {/* Main Workspace */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Canvas Container */}
        <div ref={containerRef} className="relative min-w-0 flex-1 overflow-hidden">
          <canvas ref={staticCanvasRef} className="absolute inset-0 h-full w-full" />
          <canvas
            ref={overlayCanvasRef}
            onPointerDown={(e) => { setContextMenu(null); setAddMenuOpen(false); onPointerDown(e); }}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onDoubleClick={onDoubleClick}
            onContextMenu={onContextMenu}
            onWheel={onWheel}
            className={`absolute inset-0 h-full w-full ${tool === 'pan' ? 'cursor-grab active:cursor-grabbing' : tool === 'select' ? 'cursor-default' : 'cursor-crosshair'}`}
          />

          {/* Role Perspective Badge for Viewer / Commenter */}
          {board && !canEdit && (
            <div className="glass-panel pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border-amber-500/35 px-3.5 py-1 text-[11px] font-semibold text-amber-200">
              {board.role === 'COMMENTER' ? 'Comment-only mode — canvas edits blocked by server' : 'Read-only viewer — editing & comments blocked by server'}
            </div>
          )}

          {/* Right-Click Context Menu */}
          {contextMenu && (
            <div
              className="glass-panel fixed z-50 w-44 overflow-hidden rounded-xl py-1 text-xs shadow-2xl"
              style={{ left: contextMenu.x, top: contextMenu.y }}
            >
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const dup = crdtRef.current?.duplicateObjects([contextMenu.objId]) || [];
                      if (dup.length) setSelectedIds(dup);
                      setContextMenu(null);
                    }}
                    className="flex w-full justify-between px-3 py-1.5 text-left text-slate-200 hover:bg-indigo-500/20"
                  >
                    <span>Duplicate</span><span className="font-mono text-[10px] text-slate-400">Ctrl+D</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { crdtRef.current?.setZOrder([contextMenu.objId], 'front'); setContextMenu(null); }}
                    className="block w-full px-3 py-1.5 text-left text-slate-200 hover:bg-indigo-500/20"
                  >
                    Bring to Front
                  </button>
                  <button
                    type="button"
                    onClick={() => { crdtRef.current?.setZOrder([contextMenu.objId], 'back'); setContextMenu(null); }}
                    className="block w-full px-3 py-1.5 text-left text-slate-200 hover:bg-indigo-500/20"
                  >
                    Send to Back
                  </button>
                </>
              )}
              {canComment && (
                <button
                  type="button"
                  onClick={() => { setSelectedIds([contextMenu.objId]); setRightPanel('comments'); setContextMenu(null); }}
                  className="block w-full px-3 py-1.5 text-left text-cyan-200 hover:bg-indigo-500/20"
                >
                  Pin Comment
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => { crdtRef.current?.deleteObjects([contextMenu.objId]); setSelectedIds([]); setContextMenu(null); }}
                  className="block w-full border-t border-slate-700/60 px-3 py-1.5 text-left text-rose-300 hover:bg-rose-500/20"
                >
                  Delete
                </button>
              )}
            </div>
          )}

          {/* AI Constellation Shimmer Overlay */}
          {aiRunning && (
            <div className="ai-shimmer-ring pointer-events-none absolute inset-0 opacity-25 mix-blend-screen" />
          )}

          {/* Active Tool Hint Pill (e.g. Connector step 1/2) */}
          {canEdit && tool === 'connector' && (
            <div className="glass-panel pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border-cyan-400/45 px-3.5 py-1 text-[11px] font-semibold text-cyan-200">
              {connectorSourceId ? 'Connector: click target shape to finish (Esc to cancel)' : 'Connector: click source shape first (Esc to cancel)'}
            </div>
          )}

          {/* Inline Double-Click Text Editor with Canvas @Mention Autocomplete */}
          {editingObj && (
            <div
              style={{
                left: editingObj.x * camera.zoom + camera.x,
                top: editingObj.y * camera.zoom + camera.y,
                width: Math.max(180, editingObj.w * camera.zoom),
              }}
              className="absolute z-40"
            >
              <textarea
                autoFocus
                value={editingText}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditingText(val);
                  const m = val.match(/@([\w.+\-]*)$/);
                  setMentionQuery(m ? m[1] : null);
                }}
                onBlur={() => {
                  // Small delay so clicking a mention option fires before closing
                  window.setTimeout(() => commitTextEdit(), 150);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setEditingId(null);
                    setMentionQuery(null);
                  } else if (e.key === 'Tab' && matchingMentions.length > 0) {
                    e.preventDefault();
                    insertCanvasMention(matchingMentions[0].displayName);
                  } else if (e.key === 'Enter' && !e.shiftKey && editingObj.type !== 'sticky') {
                    e.preventDefault();
                    commitTextEdit();
                  }
                }}
                style={{
                  width: '100%',
                  height: Math.max(46, editingObj.h * camera.zoom),
                  backgroundColor: editingObj.type === 'sticky' || (editingObj.color && !editingObj.color.startsWith('rgba') && editingObj.color !== 'transparent')
                    ? editingObj.color
                    : '#0F172A',
                  color: getReadableTextColor(editingObj.color, theme),
                }}
                className="resize-none rounded-lg border-2 border-indigo-400 p-2 text-xs font-medium shadow-2xl focus:outline-none"
                placeholder="Type text… use @ to mention teammates"
              />
              {mentionQuery !== null && matchingMentions.length > 0 && (
                <div className="glass-panel mt-1 max-h-44 overflow-y-auto rounded-xl border border-cyan-500/40 p-1 shadow-2xl">
                  <div className="px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-cyan-300">Mention on canvas (Tab to insert)</div>
                  {matchingMentions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertCanvasMention(p.displayName);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-100 hover:bg-indigo-500/25"
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.avatarColor }} />
                      <span className="font-semibold">{p.displayName}</span>
                      <span className="ml-auto rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-300">{p.role}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Floating Left Tool Dock */}
          <div className="glass-panel absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1 rounded-2xl p-1.5">
            {TOOL_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={!canEdit && item.id !== 'select' && item.id !== 'pan'}
                onClick={() => { setTool(item.id); connectorFromRef.current = null; }}
                title={`${item.label} (${item.shortcut})`}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                  tool === item.id
                    ? 'bg-indigo-600 text-white shadow-aurora'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                } disabled:opacity-35`}
              >
                <item.icon className="h-4 w-4" />
              </button>
            ))}
            <div className="my-1 border-t border-slate-700/60" />
            <button type="button" disabled={!canUndo} onClick={() => crdtRef.current?.undo()} title="Undo (Ctrl+Z)" className="flex h-8 w-9 items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 disabled:opacity-30">
              <Undo2 className="h-4 w-4" />
            </button>
            <button type="button" disabled={!canRedo} onClick={() => crdtRef.current?.redo()} title="Redo (Ctrl+Shift+Z)" className="flex h-8 w-9 items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 disabled:opacity-30">
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          {/* Floating Selected Object Color/Action Strip */}
          {canEdit && selectedObj && (
            <div className="glass-panel absolute bottom-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-2xl px-3 py-2">
              {(selectedObj.type === 'sticky' ? STICKY_PALETTE : SHAPE_PALETTE).map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => crdtRef.current?.updateObject(selectedObj.id, { color: c.hex })}
                  style={{ backgroundColor: c.hex }}
                  className="h-5 w-5 rounded-full border border-white/30 transition hover:scale-125"
                  title={c.name}
                />
              ))}
              <button
                type="button"
                onClick={() => { crdtRef.current?.deleteObjects(selectedIds); setSelectedIds([]); }}
                className="ml-2 rounded-lg p-1 text-rose-300 hover:bg-rose-500/20"
                title="Delete selected"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Bottom-Left Zoom Controls */}
          <div className="glass-panel absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-xl px-2 py-1 text-xs">
            <button type="button" onClick={() => setCamera((c) => ({ ...c, zoom: Math.max(0.1, c.zoom * 0.8) }))} className="rounded p-1 hover:bg-slate-800"><ZoomOut className="h-3.5 w-3.5" /></button>
            <span className="min-w-[42px] text-center font-mono text-[11px]">{Math.round(camera.zoom * 100)}%</span>
            <button type="button" onClick={() => setCamera((c) => ({ ...c, zoom: Math.min(4, c.zoom * 1.25) }))} className="rounded p-1 hover:bg-slate-800"><ZoomIn className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => setCamera({ x: 80, y: 80, zoom: 1 })} className="rounded p-1 hover:bg-slate-800" title="Reset view"><Maximize2 className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => setModal('shortcuts')} className="ml-1 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white" title="Shortcuts (?)"><Keyboard className="h-3.5 w-3.5" /></button>
          </div>

          {/* Bottom-Right Interactive Minimap Radar */}
          <Minimap
            objects={objects}
            camera={camera}
            viewportW={containerRef.current?.clientWidth || 1024}
            viewportH={containerRef.current?.clientHeight || 720}
            theme={theme}
            onJump={(wx, wy) => {
              const cw = containerRef.current?.clientWidth || 1024;
              const ch = containerRef.current?.clientHeight || 720;
              setCamera((c) => ({ ...c, x: cw / 2 - wx * c.zoom, y: ch / 2 - wy * c.zoom }));
            }}
          />
        </div>

        {/* Right Docked Panels */}
        {rightPanel === 'ai' && boardId && (
          <AiPanel
            boardId={boardId}
            selectedIds={selectedIds}
            canEdit={canEdit}
            onClose={() => setRightPanel('none')}
            onUndoAiBatch={(jobId) => {
              const ok = crdtRef.current?.undoAiBatch(jobId);
              if (ok) toast.success('AI batch undone across all connected clients!');
              else toast.error('Only the user who triggered this AI job can undo its batch.');
            }}
            onCritiqueChanged={() => setCommentsRev((r) => r + 1)}
            onRunningChange={setAiRunning}
          />
        )}
        {rightPanel === 'comments' && boardId && user && (
          <CommentsPanel
            boardId={boardId}
            selectedObjectId={selectedIds[0] || null}
            canComment={canComment}
            isOwner={isOwner}
            currentUserId={user.id}
            commentsRev={commentsRev}
            onClose={() => setRightPanel('none')}
            onFocusObject={focusObject}
          />
        )}
      </div>

      {/* Modals */}
      {modal === 'history' && boardId && <HistoryDialog boardId={boardId} canEdit={canEdit} onClose={() => setModal('none')} />}
      {modal === 'export' && <ExportDialog objects={objects} title={board?.title || 'Mirro'} theme={theme} onClose={() => setModal('none')} />}
      {modal === 'templates' && <TemplatesDialog onSelect={applyTemplate} onClose={() => setModal('none')} />}
      {modal === 'share' && boardId && <ShareDialog boardId={boardId} onClose={() => setModal('none')} />}
      {modal === 'voice' && (
        <VoiceStickyModal
          onClose={() => setModal('none')}
          onAddNotes={(texts, color) => {
            const ox = Math.round(-camera.x / camera.zoom + 140);
            const oy = Math.round(-camera.y / camera.zoom + 140);
            crdtRef.current?.batchCreate(
              texts.map((t, i) => ({
                type: 'sticky',
                x: ox + (i % 3) * 220,
                y: oy + Math.floor(i / 3) * 170,
                w: 200,
                h: 150,
                text: t,
                color,
              }))
            );
            toast.success(`Added ${texts.length} voice sticky note(s)`);
          }}
        />
      )}
      {modal === 'shortcuts' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-sm rounded-2xl p-5">
            <div className="mb-3 flex items-center justify-between border-b border-slate-700/60 pb-2">
              <h2 className="font-display text-sm font-bold text-white">Keyboard Shortcuts</h2>
              <button type="button" onClick={() => setModal('none')} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-1.5 font-mono text-xs text-slate-200">
              {TOOL_ITEMS.map((t) => (
                <div key={t.id} className="flex justify-between">
                  <span className="text-slate-300">{t.label}</span>
                  <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-indigo-300">{t.shortcut}</kbd>
                </div>
              ))}
              <div className="flex justify-between border-t border-slate-800 pt-2"><span>Undo / Redo</span><kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-indigo-300">Ctrl+Z / Shift+Z</kbd></div>
              <div className="flex justify-between"><span>Zoom to cursor</span><kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-indigo-300">Ctrl + Wheel</kbd></div>
              <div className="flex justify-between"><span>Pan canvas</span><kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-indigo-300">Space + Drag</kbd></div>
              <div className="flex justify-between"><span>Delete selected</span><kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-indigo-300">Delete</kbd></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

