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
  fontSize?: number;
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
    description: 'Clean 3-column retro board with wins, blockers, and owned action items ready for AI clustering.',
    accent: '#10B981',
    items: [
      { key: 'title', type: 'text', x: 0, y: -44, w: 520, h: 34, text: 'Sprint Retrospective — Team Sync', color: 'transparent', fontSize: 22, zIndex: 2 },
      { key: 'f1', type: 'frame', x: 0, y: 0, w: 330, h: 520, text: 'Went Well', color: 'rgba(16,185,129,0.11)', zIndex: 0 },
      { key: 'f2', type: 'frame', x: 366, y: 0, w: 330, h: 520, text: 'Needs Improvement', color: 'rgba(244,63,94,0.11)', zIndex: 0 },
      { key: 'f3', type: 'frame', x: 732, y: 0, w: 330, h: 520, text: 'Action Items', color: 'rgba(99,102,241,0.11)', zIndex: 0 },
      { key: 's1', type: 'sticky', x: 32, y: 64, w: 266, h: 126, text: 'Zero-downtime release shipped on schedule with no rollbacks.', color: '#BBF7D0', zIndex: 1 },
      { key: 's2', type: 'sticky', x: 32, y: 210, w: 266, h: 126, text: 'Pair reviews caught two race conditions before staging.', color: '#BBF7D0', zIndex: 1 },
      { key: 's3', type: 'sticky', x: 32, y: 356, w: 266, h: 126, text: 'Canvas FPS jumped to 140+ at 2,000 objects after culling.', color: '#A7F3D0', zIndex: 1 },
      { key: 's4', type: 'sticky', x: 398, y: 64, w: 266, h: 126, text: 'Flaky integration tests slowed down PR merges.', color: '#FECDD3', zIndex: 1 },
      { key: 's5', type: 'sticky', x: 398, y: 210, w: 266, h: 126, text: 'API contract changes landed mid-sprint without notice.', color: '#FED7AA', zIndex: 1 },
      { key: 's6', type: 'sticky', x: 398, y: 356, w: 266, h: 126, text: 'Docs for local fallback port lagged behind setup script.', color: '#FEF08A', zIndex: 1 },
      { key: 's7', type: 'sticky', x: 764, y: 64, w: 266, h: 126, text: 'Add contract tests for eval hooks (@backend).', color: '#BFDBFE', zIndex: 1 },
      { key: 's8', type: 'sticky', x: 764, y: 210, w: 266, h: 126, text: 'Quarantine flaky spec & track stability weekly (@qa).', color: '#E9D5FF', zIndex: 1 },
      { key: 's9', type: 'sticky', x: 764, y: 356, w: 266, h: 126, text: 'Run 15-min API freeze review before sprint kick-off.', color: '#BFDBFE', zIndex: 1 },
    ],
  },
  {
    id: 'user-journey',
    name: 'User Journey Map',
    category: 'Product',
    description: '4-stage journey linking user actions, touchpoints, pain points, and product opportunities.',
    accent: '#22D3EE',
    items: [
      { key: 'title', type: 'text', x: 0, y: -44, w: 540, h: 34, text: 'Customer Journey Map — First Session', color: 'transparent', fontSize: 22, zIndex: 2 },
      { key: 'f', type: 'frame', x: 0, y: 0, w: 1120, h: 560, text: 'End-to-End Experience Lanes', color: 'rgba(34,211,238,0.08)', zIndex: 0 },
      { key: 'p1', type: 'rect', x: 36, y: 62, w: 228, h: 64, text: '1. Discover', color: '#0E7490', strokeColor: '#67E8F9', zIndex: 2 },
      { key: 'p2', type: 'rect', x: 308, y: 62, w: 228, h: 64, text: '2. Sign Up', color: '#4338CA', strokeColor: '#A5B4FC', zIndex: 2 },
      { key: 'p3', type: 'rect', x: 580, y: 62, w: 228, h: 64, text: '3. First Board', color: '#6D28D9', strokeColor: '#C4B5FD', zIndex: 2 },
      { key: 'p4', type: 'rect', x: 852, y: 62, w: 228, h: 64, text: '4. Invite & Ship', color: '#047857', strokeColor: '#6EE7B7', zIndex: 2 },
      { key: 'e1', type: 'connector', x: 264, y: 94, w: 44, h: 2, text: '', color: '#67E8F9', fromKey: 'p1', toKey: 'p2', zIndex: 1 },
      { key: 'e2', type: 'connector', x: 536, y: 94, w: 44, h: 2, text: '', color: '#A5B4FC', fromKey: 'p2', toKey: 'p3', zIndex: 1 },
      { key: 'e3', type: 'connector', x: 808, y: 94, w: 44, h: 2, text: '', color: '#C4B5FD', fromKey: 'p3', toKey: 'p4', zIndex: 1 },
      { key: 'l1', type: 'text', x: 36, y: 150, w: 200, h: 24, text: 'Touchpoints & Actions', color: 'transparent', fontSize: 13, zIndex: 2 },
      { key: 'n1', type: 'sticky', x: 36, y: 180, w: 228, h: 145, text: 'Opens live demo link; sees obsidian studio and smooth zoom.', color: '#BFDBFE', zIndex: 2 },
      { key: 'n2', type: 'sticky', x: 308, y: 180, w: 228, h: 145, text: 'Creates account in <15s; starter board auto-provisioned.', color: '#FEF08A', zIndex: 2 },
      { key: 'n3', type: 'sticky', x: 580, y: 180, w: 228, h: 145, text: 'Adds sticky notes, dictates via voice, tries AI diagram.', color: '#E9D5FF', zIndex: 2 },
      { key: 'n4', type: 'sticky', x: 852, y: 180, w: 228, h: 145, text: 'Shares role-scoped link; watches live cursors merge.', color: '#BBF7D0', zIndex: 2 },
      { key: 'l2', type: 'text', x: 36, y: 348, w: 240, h: 24, text: 'Pain Points & Opportunities', color: 'transparent', fontSize: 13, zIndex: 2 },
      { key: 'o1', type: 'sticky', x: 36, y: 378, w: 228, h: 140, text: 'Opportunity: 1-click "Try Live Demo" skips signup friction.', color: '#FED7AA', zIndex: 2 },
      { key: 'o2', type: 'sticky', x: 308, y: 378, w: 228, h: 140, text: 'Pain point: users hesitate on strict password symbol rules.', color: '#FECDD3', zIndex: 2 },
      { key: 'o3', type: 'sticky', x: 580, y: 378, w: 228, h: 140, text: 'Opportunity: surface quick-pick prompts inside AI panel.', color: '#FED7AA', zIndex: 2 },
      { key: 'o4', type: 'sticky', x: 852, y: 378, w: 228, h: 140, text: 'Opportunity: add Slack/email digest for @mentions.', color: '#BFDBFE', zIndex: 2 },
    ],
  },
  {
    id: 'kanban',
    name: 'Kanban Board',
    category: 'Delivery',
    description: 'Four balanced workflow columns with crisp task cards and clear delivery flow.',
    accent: '#6366F1',
    items: [
      { key: 'title', type: 'text', x: 0, y: -44, w: 460, h: 34, text: 'Delivery Kanban — Active Sprint', color: 'transparent', fontSize: 22, zIndex: 2 },
      { key: 'f1', type: 'frame', x: 0, y: 0, w: 268, h: 490, text: 'Backlog (2)', color: 'rgba(148,163,184,0.11)', zIndex: 0 },
      { key: 'f2', type: 'frame', x: 298, y: 0, w: 268, h: 490, text: 'In Progress (2)', color: 'rgba(245,158,11,0.11)', zIndex: 0 },
      { key: 'f3', type: 'frame', x: 596, y: 0, w: 268, h: 490, text: 'In Review (1)', color: 'rgba(139,92,246,0.11)', zIndex: 0 },
      { key: 'f4', type: 'frame', x: 894, y: 0, w: 268, h: 490, text: 'Done (2)', color: 'rgba(16,185,129,0.11)', zIndex: 0 },
      { key: 'k1', type: 'sticky', x: 26, y: 66, w: 216, h: 120, text: 'P2 · Character-level Y.Text collaboration inside notes', color: '#FEF08A', zIndex: 1 },
      { key: 'k2', type: 'sticky', x: 26, y: 206, w: 216, h: 120, text: 'P2 · Custom user-saved board templates library', color: '#BFDBFE', zIndex: 1 },
      { key: 'k3', type: 'sticky', x: 324, y: 66, w: 216, h: 120, text: 'P1 · Redis Pub/Sub outage recovery verification', color: '#FED7AA', zIndex: 1 },
      { key: 'k4', type: 'sticky', x: 324, y: 206, w: 216, h: 120, text: 'P1 · Live Vercel + Render + Supabase deployment', color: '#FED7AA', zIndex: 1 },
      { key: 'k5', type: 'sticky', x: 622, y: 66, w: 216, h: 120, text: 'PR · Playwright 6-browser CRDT & contrast suite', color: '#E9D5FF', zIndex: 1 },
      { key: 'k6', type: 'sticky', x: 920, y: 66, w: 216, h: 120, text: 'DONE · Advisory-locked snapshot compaction', color: '#BBF7D0', zIndex: 1 },
      { key: 'k7', type: 'sticky', x: 920, y: 206, w: 216, h: 120, text: 'DONE · BCrypt-12, AES-256-GCM & OWASP headers', color: '#BBF7D0', zIndex: 1 },
    ],
  },
  {
    id: 'swot',
    name: 'SWOT Analysis',
    category: 'Strategy',
    description: 'Balanced 2×2 strategic matrix with two starter notes in every quadrant.',
    accent: '#F59E0B',
    items: [
      { key: 'title', type: 'text', x: 0, y: -44, w: 480, h: 34, text: 'SWOT Strategic Matrix', color: 'transparent', fontSize: 22, zIndex: 2 },
      { key: 'f1', type: 'frame', x: 0, y: 0, w: 490, h: 270, text: 'Strengths', color: 'rgba(16,185,129,0.11)', zIndex: 0 },
      { key: 'f2', type: 'frame', x: 520, y: 0, w: 490, h: 270, text: 'Weaknesses', color: 'rgba(244,63,94,0.11)', zIndex: 0 },
      { key: 'f3', type: 'frame', x: 0, y: 300, w: 490, h: 270, text: 'Opportunities', color: 'rgba(99,102,241,0.11)', zIndex: 0 },
      { key: 'f4', type: 'frame', x: 520, y: 300, w: 490, h: 270, text: 'Threats', color: 'rgba(245,158,11,0.11)', zIndex: 0 },
      { key: 's1', type: 'sticky', x: 28, y: 66, w: 206, h: 150, text: 'Conflict-free Yjs CRDT sync with offline IndexedDB merge.', color: '#BBF7D0', zIndex: 1 },
      { key: 's2', type: 'sticky', x: 256, y: 66, w: 206, h: 150, text: '140+ FPS canvas rendering via dual-layer R-Tree culling.', color: '#A7F3D0', zIndex: 1 },
      { key: 's3', type: 'sticky', x: 548, y: 66, w: 206, h: 150, text: 'Single Redis relay pauses cross-node live updates if down.', color: '#FECDD3', zIndex: 1 },
      { key: 's4', type: 'sticky', x: 776, y: 66, w: 206, h: 150, text: 'Offline AI engine is deterministic unless LLM key is set.', color: '#FED7AA', zIndex: 1 },
      { key: 's5', type: 'sticky', x: 28, y: 366, w: 206, h: 150, text: 'Automated AI design critique directly in team workflows.', color: '#BFDBFE', zIndex: 1 },
      { key: 's6', type: 'sticky', x: 256, y: 366, w: 206, h: 150, text: 'Voice-to-sticky capture speeds up live mobile brainstorms.', color: '#E9D5FF', zIndex: 1 },
      { key: 's7', type: 'sticky', x: 548, y: 366, w: 206, h: 150, text: 'Mature incumbents with broad enterprise SSO integrations.', color: '#FEF08A', zIndex: 1 },
      { key: 's8', type: 'sticky', x: 776, y: 366, w: 206, h: 150, text: 'Free-tier hosting cold starts impact first-load latency.', color: '#FED7AA', zIndex: 1 },
    ],
  },
  {
    id: 'system-design',
    name: 'System Design Starter',
    category: 'Engineering',
    description: 'Layered cloud architecture with Gateway, Cache, DB, and Async Worker — great for AI Critique!',
    accent: '#A78BFA',
    items: [
      { key: 'title', type: 'text', x: 0, y: -44, w: 560, h: 34, text: 'Distributed System Architecture Starter', color: 'transparent', fontSize: 22, zIndex: 2 },
      { key: 'f', type: 'frame', x: 0, y: 0, w: 1120, h: 460, text: 'Production Request & Async Pipeline', color: 'rgba(99,102,241,0.09)', zIndex: 0 },
      { key: 'c', type: 'ellipse', x: 42, y: 170, w: 152, h: 78, text: 'Web / Mobile\nClient', color: '#334155', strokeColor: '#94A3B8', zIndex: 2 },
      { key: 'lb', type: 'rect', x: 266, y: 170, w: 170, h: 78, text: 'API Gateway\n& Load Balancer', color: '#4338CA', strokeColor: '#A5B4FC', zIndex: 2 },
      { key: 'api', type: 'rect', x: 510, y: 170, w: 176, h: 78, text: 'Core API Service\n(Stateless)', color: '#4F46E5', strokeColor: '#C7D2FE', zIndex: 2 },
      { key: 'cache', type: 'rect', x: 786, y: 74, w: 184, h: 74, text: 'Redis Cache\n& Pub/Sub', color: '#B45309', strokeColor: '#FCD34D', zIndex: 2 },
      { key: 'db', type: 'rect', x: 786, y: 184, w: 184, h: 78, text: 'PostgreSQL 16\n(Primary)', color: '#047857', strokeColor: '#6EE7B7', zIndex: 2 },
      { key: 'worker', type: 'rect', x: 786, y: 300, w: 184, h: 74, text: 'Async AI Worker\n(SKIP LOCKED)', color: '#6D28D9', strokeColor: '#C4B5FD', zIndex: 2 },
      { key: 'obs', type: 'sticky', x: 42, y: 318, w: 280, h: 100, text: 'Tip: Open the AI panel and click "Review & Leave Comments" to critique bottlenecks.', color: '#E9D5FF', zIndex: 2 },
      { key: 'e1', type: 'connector', x: 194, y: 209, w: 72, h: 2, text: 'HTTPS', color: '#818CF8', fromKey: 'c', toKey: 'lb', zIndex: 1 },
      { key: 'e2', type: 'connector', x: 436, y: 209, w: 74, h: 2, text: 'route', color: '#818CF8', fromKey: 'lb', toKey: 'api', zIndex: 1 },
      { key: 'e3', type: 'connector', x: 686, y: 195, w: 100, h: 2, text: 'cache', color: '#FBBF24', fromKey: 'api', toKey: 'cache', zIndex: 1 },
      { key: 'e4', type: 'connector', x: 686, y: 215, w: 100, h: 2, text: 'SQL', color: '#34D399', fromKey: 'api', toKey: 'db', zIndex: 1 },
      { key: 'e5', type: 'connector', x: 878, y: 262, w: 2, h: 38, text: 'poll', color: '#A78BFA', fromKey: 'db', toKey: 'worker', zIndex: 1 },
    ],
  },
  {
    id: 'brainstorm-affinity',
    name: 'Brainstorm & AI Cluster',
    category: 'AI Demo',
    description: '8 unclustered team sticky notes ready for one-click AI Facilitator theme clustering.',
    accent: '#EC4899',
    items: [
      { key: 'title', type: 'text', x: 0, y: -44, w: 580, h: 34, text: 'Open Brainstorm — Select & Run AI Cluster', color: 'transparent', fontSize: 22, zIndex: 2 },
      { key: 'f', type: 'frame', x: 0, y: 0, w: 980, h: 420, text: 'Unclustered Ideas (click AI -> Cluster Notes)', color: 'rgba(236,72,153,0.09)', zIndex: 0 },
      { key: 'b1', type: 'sticky', x: 40, y: 74, w: 205, h: 125, text: 'Slow cold load when board exceeds 2k shapes', color: '#FEF08A', zIndex: 1 },
      { key: 'b2', type: 'sticky', x: 270, y: 92, w: 205, h: 125, text: 'Add rate limiting firewall on login routes', color: '#FECDD3', zIndex: 1 },
      { key: 'b3', type: 'sticky', x: 500, y: 66, w: 205, h: 125, text: 'Dark mode contrast polish on mobile dialogs', color: '#BFDBFE', zIndex: 1 },
      { key: 'b4', type: 'sticky', x: 730, y: 96, w: 205, h: 125, text: 'Use Gemini to summarize sprint themes automatically', color: '#E9D5FF', zIndex: 1 },
      { key: 'b5', type: 'sticky', x: 56, y: 234, w: 205, h: 125, text: 'Cache hot reads in Redis to cut latency', color: '#FED7AA', zIndex: 1 },
      { key: 'b6', type: 'sticky', x: 286, y: 248, w: 205, h: 125, text: 'Fix bug causing error when JWT token expires', color: '#FECDD3', zIndex: 1 },
      { key: 'b7', type: 'sticky', x: 516, y: 224, w: 205, h: 125, text: 'Improve cursor presence pills & zoom UX', color: '#BBF7D0', zIndex: 1 },
      { key: 'b8', type: 'sticky', x: 746, y: 244, w: 205, h: 125, text: 'Voice dictation prompt straight into AI diagrams', color: '#E9D5FF', zIndex: 1 },
    ],
  },
  {
    id: 'incident-postmortem',
    name: 'Incident Postmortem',
    category: 'Engineering',
    description: 'Structured blameless incident timeline, 5-Whys root cause chain, and preventive actions.',
    accent: '#F43F5E',
    items: [
      { key: 'title', type: 'text', x: 0, y: -44, w: 540, h: 34, text: 'Blameless Incident Postmortem', color: 'transparent', fontSize: 22, zIndex: 2 },
      { key: 'f1', type: 'frame', x: 0, y: 0, w: 1020, h: 210, text: '1. Event Timeline', color: 'rgba(244,63,94,0.09)', zIndex: 0 },
      { key: 't1', type: 'rect', x: 34, y: 74, w: 200, h: 86, text: '14:02 UTC\nAlert Triggered', color: '#9F1239', strokeColor: '#FDA4AF', zIndex: 2 },
      { key: 't2', type: 'rect', x: 284, y: 74, w: 200, h: 86, text: '14:09 UTC\nTraffic Shifted', color: '#B45309', strokeColor: '#FCD34D', zIndex: 2 },
      { key: 't3', type: 'rect', x: 534, y: 74, w: 200, h: 86, text: '14:18 UTC\nRoot Cause Found', color: '#4338CA', strokeColor: '#A5B4FC', zIndex: 2 },
      { key: 't4', type: 'rect', x: 784, y: 74, w: 200, h: 86, text: '14:26 UTC\nResolved & Healthy', color: '#047857', strokeColor: '#6EE7B7', zIndex: 2 },
      { key: 'et1', type: 'connector', x: 234, y: 117, w: 50, h: 2, text: '', color: '#FDA4AF', fromKey: 't1', toKey: 't2', zIndex: 1 },
      { key: 'et2', type: 'connector', x: 484, y: 117, w: 50, h: 2, text: '', color: '#FCD34D', fromKey: 't2', toKey: 't3', zIndex: 1 },
      { key: 'et3', type: 'connector', x: 734, y: 117, w: 50, h: 2, text: '', color: '#6EE7B7', fromKey: 't3', toKey: 't4', zIndex: 1 },
      { key: 'f2', type: 'frame', x: 0, y: 240, w: 495, h: 240, text: '2. Contributing Factors (5 Whys)', color: 'rgba(245,158,11,0.09)', zIndex: 0 },
      { key: 'f3', type: 'frame', x: 525, y: 240, w: 495, h: 240, text: '3. Preventive Follow-ups', color: 'rgba(16,185,129,0.09)', zIndex: 0 },
      { key: 'w1', type: 'sticky', x: 28, y: 300, w: 438, h: 146, text: '1. Why? Connection pool exhausted during spike.\n2. Why? Missing query timeout on batch report.\n3. Why? Load test skipped heavy concurrent exports.', color: '#FEF08A', zIndex: 1 },
      { key: 'a1', type: 'sticky', x: 553, y: 300, w: 210, h: 146, text: 'Add strict 5s statement timeout & pool alerts.', color: '#BBF7D0', zIndex: 1 },
      { key: 'a2', type: 'sticky', x: 781, y: 300, w: 210, h: 146, text: 'Move heavy reports to async worker queue.', color: '#BFDBFE', zIndex: 1 },
    ],
  },
];
