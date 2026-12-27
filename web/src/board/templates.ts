import { BoardObjectType } from '@/types';

export interface TemplateItem {
  key: string;
  type: BoardObjectType;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  strokeColor?: string;
  fromKey?: string;
  toKey?: string;
  zIndex?: number;
}

export interface BoardTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  accent: string;
  items: TemplateItem[];
}

export const BOARD_TEMPLATES: BoardTemplate[] = [
  {
    id: 'retro',
    name: 'Sprint Retrospective',
    category: 'Agile',
    description: 'What went well, what didn\'t, and concrete action items ready for clustering.',
    accent: '#10B981',
    items: [
      { key: 'f1', type: 'frame', x: 0, y: 0, w: 320, h: 440, text: 'Went Well', color: 'rgba(16,185,129,0.12)', zIndex: 0 },
      { key: 'f2', type: 'frame', x: 360, y: 0, w: 320, h: 440, text: 'Needs Improvement', color: 'rgba(244,63,94,0.12)', zIndex: 0 },
      { key: 'f3', type: 'frame', x: 720, y: 0, w: 320, h: 440, text: 'Action Items', color: 'rgba(99,102,241,0.12)', zIndex: 0 },
      { key: 's1', type: 'sticky', x: 36, y: 70, w: 248, h: 130, text: 'Zero-downtime deployment worked smoothly', color: '#BBF7D0', zIndex: 1 },
      { key: 's2', type: 'sticky', x: 36, y: 224, w: 248, h: 130, text: 'Strong collaboration across backend and UI', color: '#BBF7D0', zIndex: 1 },
      { key: 's3', type: 'sticky', x: 396, y: 70, w: 248, h: 130, text: 'Need faster CI feedback on flaky tests', color: '#FECDD3', zIndex: 1 },
      { key: 's4', type: 'sticky', x: 396, y: 224, w: 248, h: 130, text: 'API specs shifted mid-sprint', color: '#FED7AA', zIndex: 1 },
      { key: 's5', type: 'sticky', x: 756, y: 70, w: 248, h: 130, text: 'Add contract tests for eval endpoints', color: '#BFDBFE', zIndex: 1 },
      { key: 's6', type: 'sticky', x: 756, y: 224, w: 248, h: 130, text: 'Automate release checklist before Friday', color: '#E9D5FF', zIndex: 1 },
    ],
  },
  {
    id: 'user-journey',
    name: 'User Journey Map',
    category: 'Product',
    description: 'End-to-end customer touchpoints across discovery, onboarding, usage, and retention.',
    accent: '#22D3EE',
    items: [
      { key: 'f', type: 'frame', x: 0, y: 0, w: 1080, h: 420, text: 'User Journey Map', color: 'rgba(34,211,238,0.10)', zIndex: 0 },
      { key: 'p1', type: 'rect', x: 36, y: 68, w: 220, h: 64, text: '1. Discover', color: '#0E7490', strokeColor: '#67E8F9', zIndex: 2 },
      { key: 'p2', type: 'rect', x: 296, y: 68, w: 220, h: 64, text: '2. Sign Up', color: '#4338CA', strokeColor: '#A5B4FC', zIndex: 2 },
      { key: 'p3', type: 'rect', x: 556, y: 68, w: 220, h: 64, text: '3. First Board', color: '#6D28D9', strokeColor: '#C4B5FD', zIndex: 2 },
      { key: 'p4', type: 'rect', x: 816, y: 68, w: 220, h: 64, text: '4. Invite Team', color: '#047857', strokeColor: '#6EE7B7', zIndex: 2 },
      { key: 'e1', type: 'connector', x: 256, y: 100, w: 40, h: 4, text: '', color: '#94A3B8', fromKey: 'p1', toKey: 'p2', zIndex: 1 },
      { key: 'e2', type: 'connector', x: 516, y: 100, w: 40, h: 4, text: '', color: '#94A3B8', fromKey: 'p2', toKey: 'p3', zIndex: 1 },
      { key: 'e3', type: 'connector', x: 776, y: 100, w: 40, h: 4, text: '', color: '#94A3B8', fromKey: 'p3', toKey: 'p4', zIndex: 1 },
      { key: 'n1', type: 'sticky', x: 36, y: 170, w: 220, h: 170, text: 'Lands from demo link; instantly understands realtime value.', color: '#BFDBFE', zIndex: 2 },
      { key: 'n2', type: 'sticky', x: 296, y: 170, w: 220, h: 170, text: 'Creates account in <15s; starter board pre-created.', color: '#FEF08A', zIndex: 2 },
      { key: 'n3', type: 'sticky', x: 556, y: 170, w: 220, h: 170, text: 'Tries sticky notes, AI diagram, and voice capture.', color: '#E9D5FF', zIndex: 2 },
      { key: 'n4', type: 'sticky', x: 816, y: 170, w: 220, h: 170, text: 'Copies share link; sees live teammate cursors.', color: '#BBF7D0', zIndex: 2 },
    ],
  },
  {
    id: 'kanban',
    name: 'Kanban Board',
    category: 'Delivery',
    description: 'Simple Backlog, In Progress, Review, and Done columns.',
    accent: '#6366F1',
    items: [
      { key: 'f1', type: 'frame', x: 0, y: 0, w: 260, h: 400, text: 'Backlog', color: 'rgba(148,163,184,0.12)', zIndex: 0 },
      { key: 'f2', type: 'frame', x: 290, y: 0, w: 260, h: 400, text: 'In Progress', color: 'rgba(245,158,11,0.12)', zIndex: 0 },
      { key: 'f3', type: 'frame', x: 580, y: 0, w: 260, h: 400, text: 'In Review', color: 'rgba(139,92,246,0.12)', zIndex: 0 },
      { key: 'f4', type: 'frame', x: 870, y: 0, w: 260, h: 400, text: 'Done', color: 'rgba(16,185,129,0.12)', zIndex: 0 },
      { key: 'k1', type: 'sticky', x: 28, y: 70, w: 204, h: 120, text: 'Add keyboard shortcut cheatsheet', color: '#FEF08A', zIndex: 1 },
      { key: 'k2', type: 'sticky', x: 318, y: 70, w: 204, h: 120, text: 'Redis pub/sub outage test', color: '#FED7AA', zIndex: 1 },
      { key: 'k3', type: 'sticky', x: 608, y: 70, w: 204, h: 120, text: 'Playwright 6-browser CRDT test', color: '#E9D5FF', zIndex: 1 },
      { key: 'k4', type: 'sticky', x: 898, y: 70, w: 204, h: 120, text: 'Advisory-locked compaction', color: '#BBF7D0', zIndex: 1 },
    ],
  },
  {
    id: 'swot',
    name: 'SWOT Analysis',
    category: 'Strategy',
    description: '2×2 grid for Strengths, Weaknesses, Opportunities, and Threats.',
    accent: '#F59E0B',
    items: [
      { key: 'f1', type: 'frame', x: 0, y: 0, w: 380, h: 260, text: 'Strengths', color: 'rgba(16,185,129,0.12)', zIndex: 0 },
      { key: 'f2', type: 'frame', x: 410, y: 0, w: 380, h: 260, text: 'Weaknesses', color: 'rgba(244,63,94,0.12)', zIndex: 0 },
      { key: 'f3', type: 'frame', x: 0, y: 290, w: 380, h: 260, text: 'Opportunities', color: 'rgba(99,102,241,0.12)', zIndex: 0 },
      { key: 'f4', type: 'frame', x: 410, y: 290, w: 380, h: 260, text: 'Threats', color: 'rgba(245,158,11,0.12)', zIndex: 0 },
      { key: 's1', type: 'sticky', x: 30, y: 66, w: 200, h: 130, text: 'Conflict-free CRDT sync & offline mode', color: '#BBF7D0', zIndex: 1 },
      { key: 's2', type: 'sticky', x: 440, y: 66, w: 200, h: 130, text: 'Needs Redis HA for enterprise scale', color: '#FECDD3', zIndex: 1 },
      { key: 's3', type: 'sticky', x: 30, y: 356, w: 200, h: 130, text: 'AI architecture review automation', color: '#BFDBFE', zIndex: 1 },
      { key: 's4', type: 'sticky', x: 440, y: 356, w: 200, h: 130, text: 'Large incumbents with deep ecosystems', color: '#FEF08A', zIndex: 1 },
    ],
  },
  {
    id: 'system-design',
    name: 'System Design Starter',
    category: 'Engineering',
    description: 'Pre-wired distributed system skeleton — try AI Design Critique on it!',
    accent: '#A78BFA',
    items: [
      { key: 'f', type: 'frame', x: 0, y: 0, w: 940, h: 360, text: 'System Architecture Starter', color: 'rgba(99,102,241,0.10)', zIndex: 0 },
      { key: 'c', type: 'ellipse', x: 40, y: 140, w: 150, h: 74, text: 'Web Client', color: '#334155', strokeColor: '#94A3B8', zIndex: 2 },
      { key: 'lb', type: 'rect', x: 260, y: 140, w: 165, h: 74, text: 'Load Balancer', color: '#4338CA', strokeColor: '#A5B4FC', zIndex: 2 },
      { key: 'api', type: 'rect', x: 500, y: 140, w: 165, h: 74, text: 'API Service', color: '#4F46E5', strokeColor: '#A5B4FC', zIndex: 2 },
      { key: 'db', type: 'rect', x: 735, y: 140, w: 165, h: 74, text: 'Postgres Database', color: '#047857', strokeColor: '#6EE7B7', zIndex: 2 },
      { key: 'e1', type: 'connector', x: 190, y: 177, w: 70, h: 2, text: 'HTTPS', color: '#818CF8', fromKey: 'c', toKey: 'lb', zIndex: 1 },
      { key: 'e2', type: 'connector', x: 425, y: 177, w: 75, h: 2, text: 'route', color: '#818CF8', fromKey: 'lb', toKey: 'api', zIndex: 1 },
      { key: 'e3', type: 'connector', x: 665, y: 177, w: 70, h: 2, text: 'SQL', color: '#818CF8', fromKey: 'api', toKey: 'db', zIndex: 1 },
    ],
  },
];

