import jwt from 'jsonwebtoken';
import { SyncConfig } from './config.js';

export type BoardRole = 'OWNER' | 'EDITOR' | 'COMMENTER' | 'VIEWER' | 'NONE';

export interface VerifiedUser {
  userId: string;
  email: string;
  name: string;
}

export function verifyJwt(token: string, secret: string): VerifiedUser | null {
  try {
    const decoded = jwt.verify(token, secret) as Record<string, unknown>;
    if (!decoded || typeof decoded.sub !== 'string') return null;
    return {
      userId: decoded.sub,
      email: typeof decoded.email === 'string' ? decoded.email : '',
      name: typeof decoded.name === 'string' ? decoded.name : 'Collaborator',
    };
  } catch {
    return null;
  }
}

export function canEdit(role: BoardRole): boolean {
  return role === 'OWNER' || role === 'EDITOR';
}

export async function lookupBoardRole(
  config: SyncConfig,
  boardId: string,
  userId: string
): Promise<{ allowed: boolean; role: BoardRole }> {
  try {
    const url = `${config.apiInternalUrl}/internal/boards/${encodeURIComponent(boardId)}/role?userId=${encodeURIComponent(userId)}`;
    const res = await fetch(url, {
      headers: { 'X-Internal-Key': config.internalKey },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { allowed: false, role: 'NONE' };
    const data = (await res.json()) as { allowed?: boolean; role?: BoardRole };
    if (!data.allowed || !data.role || data.role === 'NONE') {
      return { allowed: false, role: 'NONE' };
    }
    return { allowed: true, role: data.role };
  } catch {
    return { allowed: false, role: 'NONE' };
  }
}

