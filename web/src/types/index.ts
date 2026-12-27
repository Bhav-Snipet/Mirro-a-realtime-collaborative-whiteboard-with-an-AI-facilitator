export type BoardRole = 'OWNER' | 'EDITOR' | 'COMMENTER' | 'VIEWER';
export type CanvasTheme = 'blueprint' | 'paper' | 'slate';
export type ToolType = 'select' | 'pan' | 'sticky' | 'rect' | 'ellipse' | 'text' | 'connector' | 'frame' | 'pen';
export type BoardObjectType = 'sticky' | 'rect' | 'ellipse' | 'text' | 'connector' | 'frame' | 'pen';

export interface UserInfo {
  id: string;
  email: string;
  displayName: string;
  avatarColor: string;
  isSystem?: boolean;
  isDeveloper?: boolean;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  role: BoardRole;
  createdAt: string;
  updatedAt: string;
}

export interface BoardDto {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  canvasTheme: CanvasTheme;
  thumbnailColor: string;
  createdBy: string;
  role: BoardRole;
  createdAt: string;
  updatedAt: string;
}

export interface BoardObject {
  id: string;
  type: BoardObjectType;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  color?: string;
  strokeColor?: string;
  strokeWidth?: number;
  fontSize?: number;
  fromId?: string;
  toId?: string;
  parentFrameId?: string;
  points?: number[][];
  zIndex?: number;
  aiBatchId?: string;
  createdBy?: string;
  updatedAt?: number;
}

export interface CommentDto {
  id: string;
  boardId: string;
  parentId: string | null;
  anchorObjectId: string | null;
  anchorX: number | null;
  anchorY: number | null;
  body: string;
  resolved: boolean;
  aiJobId: string | null;
  aiEngine: string | null;
  severity: 'HIGH' | 'MEDIUM' | 'LOW' | null;
  createdAt: string;
  author: UserInfo;
  replies?: CommentDto[];
}

export interface NotificationDto {
  id: string;
  boardId: string;
  commentId: string | null;
  kind: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export interface AiJobDto {
  id: string;
  boardId: string;
  requestedBy: string;
  kind: 'CLUSTER' | 'DIAGRAM' | 'SUMMARY' | 'CRITIQUE';
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  progress: number;
  progressMessage: string;
  engine?: string;
  errorMessage?: string;
  result?: Record<string, unknown>;
  createdAt: string;
}

export interface VersionDto {
  id: string;
  label: string;
  objectCount: number;
  sizeBytes: number;
  createdByName: string;
  createdAt: string;
}

export interface CameraState {
  x: number; // world coordinate offset X in screen pixels
  y: number; // world coordinate offset Y in screen pixels
  zoom: number;
}

export interface RemoteCursor {
  clientId: number;
  userId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  role?: BoardRole;
  isAi?: boolean;
  lastActive: number;
}

